import { LoggerService } from '@backstage/backend-plugin-api';
import {
  CollectionReport,
  MEASURE_CATEGORIES,
  MeasureCategory,
  MeasureDefinition,
  MeasureReading,
  MeasureResult,
  PillarView,
  Period,
  SourceId,
  SourceStatus,
  ValueOverview,
} from '@veecode-platform/backstage-plugin-platform-value-common';
import {
  BUILTIN_MEASURES,
  ConfiguredMeasure,
  PlatformValueConfig,
} from '../config';
import { ExcludedUsersResolver } from '../collectors/ExcludedUsersResolver';
import {
  CollectedRun,
  DailyQueryCollector,
  DailyReading,
  KnownRun,
  TemplateRunCollector,
} from '../collectors/types';
import { isExcluded } from '../domain/builtins';
import { countRun } from '../domain/counting';
import { usesExcludedOwners, withExcludedOwners } from '../domain/ownerFilter';
import { daysCoveredBy, latestInterval } from '../domain/coverage';
import {
  compare,
  evaluate,
  evaluateBucket,
  EvaluationData,
  templateRows,
} from '../domain/evaluate';
import { collectionState, sourceState } from '../domain/sourceState';
import { dayInZone, daysOf, periodEnding } from '../domain/time';
import {
  bucketWindows,
  comparisonWindows,
  Granularity,
  granularityFor,
} from '../domain/windows';
import {
  DatabaseStore,
  SourceOutcome,
  SourceRunStatus,
} from '../store/DatabaseStore';

type QuerySourceId = 'prometheus' | 'loki';
/** The query sources in the order a collection records them. */
const QUERY_SOURCES: readonly QuerySourceId[] = ['prometheus', 'loki'];

const SOURCE_IDS: readonly SourceId[] = ['scaffolder', 'prometheus', 'loki'];

const NEVER_ABORTED = new AbortController().signal;

const NOBODY: ReadonlySet<string> = new Set();

/** The excluded users read once per collection, or why they could not be. */
type Exclusions =
  | { ok: true; users: ReadonlySet<string> }
  | { ok: false; error: string };

export interface PlatformValueServiceOptions {
  store: DatabaseStore;
  config: PlatformValueConfig;
  runCollector: TemplateRunCollector;
  queryCollector: DailyQueryCollector;
  excludedUsers: ExcludedUsersResolver;
  logger: LoggerService;
  /** Starts a collection now, outside the schedule. */
  trigger: () => Promise<void>;
  now?: () => Date;
}

interface OverviewContext {
  period: Period;
  today: string;
  granularity: Granularity;
  data: EvaluationData;
}

export class PlatformValueService {
  readonly #store: DatabaseStore;
  readonly #config: PlatformValueConfig;
  readonly #runCollector: TemplateRunCollector;
  readonly #queryCollector: DailyQueryCollector;
  readonly #excludedUsers: ExcludedUsersResolver;
  readonly #logger: LoggerService;
  readonly #trigger: () => Promise<void>;
  readonly #now: () => Date;

  constructor(options: PlatformValueServiceOptions) {
    this.#store = options.store;
    this.#config = options.config;
    this.#runCollector = options.runCollector;
    this.#queryCollector = options.queryCollector;
    this.#excludedUsers = options.excludedUsers;
    this.#logger = options.logger;
    this.#trigger = options.trigger;
    this.#now = options.now ?? (() => new Date());
  }

  /**
   * Collects every source. It never throws: a failure, including an abort of
   * `signal`, is recorded per source.
   */
  async collect(signal: AbortSignal = NEVER_ABORTED): Promise<void> {
    const now = this.#now();
    const today = dayInZone(now, this.#config.timeZone);
    const at = now.toISOString();
    const exclusions = await this.#exclusions(signal);
    await this.#collectRuns(today, at, exclusions, signal);
    await this.#collectReadings(today, at, exclusions, signal);
  }

  /** Reads the excluded users once, so every pillar excludes the same people. */
  async #exclusions(signal: AbortSignal): Promise<Exclusions> {
    try {
      return { ok: true, users: await this.#excludedUsers.resolve(signal) };
    } catch (error) {
      const message = `reading the excluded users failed: ${errorMessage(
        error,
      )}`;
      this.#logger.error(`Collecting: ${message}`);
      return { ok: false, error: message };
    }
  }

  async triggerCollection(): Promise<void> {
    await this.#trigger();
  }

  async getOverview(days: number): Promise<ValueOverview> {
    const now = this.#now();
    const timeZone = this.#config.timeZone;
    const today = dayInZone(now, timeZone);
    const period = periodEnding(today, days);
    const granularity = granularityFor(days);
    const windows = comparisonWindows(period, today);
    const span: Period = {
      from: windows?.previous.from ?? period.from,
      to: period.to,
    };

    const statuses = await this.#store.getSourceStatuses();
    const data: EvaluationData = {
      covered: new Set(
        daysCoveredBy(
          statuses.get('scaffolder')?.coverage ?? [],
          span,
          now,
          timeZone,
        ),
      ),
      runs: await this.#store.getRuns(span),
      readings: await this.#storedReadings(span),
      isConfigured: source => this.#isConfigured(source),
    };
    const context: OverviewContext = { period, today, granularity, data };

    return {
      period,
      today,
      timeZone,
      granularity,
      pillars: MEASURE_CATEGORIES.map(category =>
        this.#pillar(category, context),
      ),
      templates: templateRows(period, data),
      rules: {
        excludedGroups: this.#config.excludedGroups,
        excludedUsers: this.#config.excludedUsers,
      },
      collection: this.#collectionReport(statuses, now),
    };
  }

  async getCollection(): Promise<CollectionReport> {
    return this.#collectionReport(
      await this.#store.getSourceStatuses(),
      this.#now(),
    );
  }

  #allMeasures(): MeasureDefinition[] {
    return [...BUILTIN_MEASURES, ...this.#config.measures];
  }

  #isConfigured(source: SourceId): boolean {
    if (source === 'scaffolder') {
      return true;
    }
    return this.#config.sources[source] !== undefined;
  }

  async #storedReadings(
    span: Period,
  ): Promise<Map<string, Map<string, MeasureReading>>> {
    const readings = new Map<string, Map<string, MeasureReading>>();
    for (const measure of this.#config.measures) {
      const stored = await this.#store.getReadings(measure.id, span);
      readings.set(
        measure.id,
        new Map(
          stored.map(({ day, reading }): [string, MeasureReading] => [
            day,
            reading,
          ]),
        ),
      );
    }
    return readings;
  }

  #pillar(category: MeasureCategory, context: OverviewContext): PillarView {
    const { period, today, granularity, data } = context;
    const all = this.#allMeasures();
    const measures = all.filter(measure => measure.category === category);
    const evaluated = (measure: MeasureDefinition): MeasureResult => ({
      measure,
      period: evaluate(measure, period, data),
    });

    const binding = this.#config.pillars[category];
    if (binding.headline === undefined) {
      return {
        pillar: category,
        state: 'not-connected',
        reason: 'no-measure',
        measures: measures.map(evaluated),
      };
    }
    const headline = measureNamed(all, binding.headline);
    if (!this.#isConfigured(headline.source)) {
      return {
        pillar: category,
        state: 'not-connected',
        reason: 'source-not-configured',
        measures: measures.map(evaluated),
      };
    }

    const supporting = binding.supporting.map(id => measureNamed(all, id));
    const shown = new Set([headline.id, ...supporting.map(m => m.id)]);
    return {
      pillar: category,
      state: 'connected',
      headline: {
        measure: headline,
        period: evaluate(headline, period, data),
        comparison: compare(headline, period, today, data),
        buckets: bucketWindows(period, granularity).map(window =>
          evaluateBucket(headline, window, data, { today, granularity }),
        ),
      },
      supporting: supporting.map(evaluated),
      more: measures.filter(measure => !shown.has(measure.id)).map(evaluated),
    };
  }

  #collectionReport(
    statuses: Map<SourceId, SourceRunStatus>,
    now: Date,
  ): CollectionReport {
    const sources = SOURCE_IDS.map(id =>
      this.#sourceStatus(id, statuses.get(id), now),
    );
    const successes = sources.flatMap(({ lastSuccessAt }) =>
      lastSuccessAt === undefined ? [] : [lastSuccessAt],
    );
    return {
      state: collectionState(sources.map(source => source.state)),
      configuredSources: sources.filter(
        source => source.state !== 'not-configured',
      ).length,
      totalSources: sources.length,
      lastSuccessAt: successes.sort((a, b) => Date.parse(b) - Date.parse(a))[0],
      sources,
    };
  }

  #sourceStatus(
    id: SourceId,
    status: SourceRunStatus | undefined,
    now: Date,
  ): SourceStatus {
    return {
      id,
      state: sourceState(
        {
          configured: this.#isConfigured(id),
          lastSuccessAt: status?.lastSuccessAt,
          lastError: status?.lastError,
        },
        now,
        this.#config.staleAfterMs,
      ),
      lastRunAt: status?.lastRunAt,
      lastSuccessAt: status?.lastSuccessAt,
      lastError: status?.lastError,
      coveredFrom: latestInterval(status?.coverage ?? [])?.from,
      measureIds: this.#allMeasures()
        .filter(measure => measure.source === id)
        .map(measure => measure.id),
    };
  }

  async #collectRuns(
    today: string,
    at: string,
    exclusions: Exclusions,
    signal: AbortSignal,
  ): Promise<void> {
    if (!exclusions.ok) {
      await this.#record(
        'scaffolder',
        { ok: false, error: exclusions.error },
        at,
      );
      return;
    }
    const backfill = periodEnding(today, this.#config.backfillDays);
    try {
      const known = await this.#store.getKnownRuns(backfill);
      const runs = await this.#runCollector.collect(
        backfill,
        known,
        exclusions.users,
        signal,
      );
      signal.throwIfAborted();
      await this.#store.upsertRuns(
        runs.map(run => settle(run, known.get(run.taskId))),
        at,
      );
      signal.throwIfAborted();
      await this.#record(
        'scaffolder',
        { ok: true, coveredFrom: backfill.from },
        at,
      );
    } catch (error) {
      const message = errorMessage(error);
      this.#logger.error(`Collecting template runs failed: ${message}`);
      await this.#record('scaffolder', { ok: false, error: message }, at);
    }
  }

  async #collectReadings(
    today: string,
    at: string,
    exclusions: Exclusions,
    signal: AbortSignal,
  ): Promise<void> {
    const coveredFrom = periodEnding(today, this.#config.backfillDays).from;
    const failures = new Map<QuerySourceId, string>();
    for (const measure of this.#config.measures) {
      if (!this.#isConfigured(measure.source)) {
        continue;
      }
      const failure = await this.#collectMeasure(
        measure,
        today,
        at,
        exclusions,
        signal,
      );
      if (failure !== undefined && !failures.has(measure.source)) {
        failures.set(measure.source, failure);
      }
    }
    const measured = new Set(
      this.#config.measures.map(measure => measure.source),
    );
    for (const source of QUERY_SOURCES) {
      if (!this.#isConfigured(source)) {
        continue;
      }
      const failure = failures.get(source);
      if (failure !== undefined) {
        await this.#record(source, { ok: false, error: failure }, at);
      } else if (measured.has(source)) {
        await this.#record(source, { ok: true, coveredFrom }, at);
      } else {
        await this.#record(source, { ok: true }, at);
      }
    }
  }

  /** Returns the failure message, or undefined when every day was read. */
  async #collectMeasure(
    measure: ConfiguredMeasure,
    today: string,
    at: string,
    exclusions: Exclusions,
    signal: AbortSignal,
  ): Promise<string | undefined> {
    try {
      const query = resolvedQuery(measure.query, exclusions);
      const { days, okDays } = await this.#daysToRead(measure.id, today);
      const readings = await this.#queryCollector.readDays(
        { id: measure.id, source: measure.source, query },
        days,
        signal,
      );
      signal.throwIfAborted();
      // A failed or empty re-read must not replace the ok reading stored for
      // its day. The failure still counts for the source, below.
      await this.#store.upsertReadings(
        measure.id,
        readings.filter(
          ({ day, reading }) => reading.status === 'ok' || !okDays.has(day),
        ),
        at,
      );
      return firstFailure(readings);
    } catch (error) {
      const message = errorMessage(error);
      this.#logger.error(`Reading ${measure.id} failed: ${message}`);
      return message;
    }
  }

  /**
   * The lookback days, plus each backfill day that has no data yet or whose
   * last read failed, so an outage during the first backfill is retried. Also
   * returns the days that already hold an ok reading.
   */
  async #daysToRead(
    measureId: string,
    today: string,
  ): Promise<{ days: string[]; okDays: Set<string> }> {
    const span = Math.max(this.#config.lookbackDays, this.#config.backfillDays);
    const okDays = new Set(
      (await this.#store.getReadings(measureId, periodEnding(today, span)))
        .filter(({ reading }) => reading.status === 'ok')
        .map(({ day }) => day),
    );
    const backfill = periodEnding(today, this.#config.backfillDays);
    const lookback = periodEnding(today, this.#config.lookbackDays);
    const unread = daysOf(backfill).filter(day => !okDays.has(day));
    const days = [...new Set([...daysOf(lookback), ...unread])].sort();
    return { days, okDays };
  }

  async #record(
    source: SourceId,
    outcome: SourceOutcome,
    at: string,
  ): Promise<void> {
    try {
      await this.#store.recordSourceRun(source, outcome, at);
    } catch (error) {
      this.#logger.error(
        `Recording the ${source} status failed: ${errorMessage(error)}`,
      );
    }
  }
}

/**
 * A stored estimate stands once the run has one. Until then the collected
 * estimate is taken, so a run stored without one can be filled. Whether the
 * run is excluded is decided the first time it is stored as completed, by the
 * excluded users of that collection, and stands: a later change to the
 * excluded groups does not rewrite runs already counted.
 */
function settle(run: CollectedRun, known: KnownRun | undefined): CollectedRun {
  const estimate =
    known?.estimateHours !== undefined
      ? {
          estimateHours: known.estimateHours,
          estimateSource: known.estimateSource,
        }
      : {
          estimateHours: run.estimateHours,
          estimateSource: run.estimateSource,
        };
  const excluded =
    known?.status === 'completed' ? known.excluded : isExcluded(run);
  return {
    ...run,
    ...estimate,
    counting: countRun(
      { status: run.status, createdBy: run.createdBy },
      estimate.estimateHours,
      excluded ? new Set([run.createdBy.toLowerCase()]) : NOBODY,
    ),
  };
}

function measureNamed(
  measures: readonly MeasureDefinition[],
  id: string,
): MeasureDefinition {
  const measure = measures.find(candidate => candidate.id === id);
  if (measure === undefined) {
    throw new Error(`no measure with id '${id}'`);
  }
  return measure;
}

/** The query with the excluded owners written in, when it asks for them. */
function resolvedQuery(query: string, exclusions: Exclusions): string {
  if (!usesExcludedOwners(query)) {
    return query;
  }
  if (!exclusions.ok) {
    throw new Error(exclusions.error);
  }
  return withExcludedOwners(query, exclusions.users);
}

function firstFailure(readings: DailyReading[]): string | undefined {
  for (const { reading } of readings) {
    if (reading.status === 'error') {
      return reading.message;
    }
  }
  return undefined;
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
