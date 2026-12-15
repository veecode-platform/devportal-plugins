import { LoggerService } from '@backstage/backend-plugin-api';
import { NotFoundError } from '@backstage/errors';
import {
  DailyPoint,
  MeasureDefinition,
  MeasureReading,
  MeasureSeries,
  MeasureSummary,
  Period,
  SourceId,
  SourceStatus,
  TemplateEstimate,
  TemplateRun,
  TIME_SAVED_ANNOTATION,
  TimeSavedDetail,
  ValueSummary,
} from '@veecode-platform/backstage-plugin-platform-value-common';
import {
  BUILTIN_MEASURES,
  ConfiguredMeasure,
  PlatformValueConfig,
} from '../config';
import {
  CollectedRun,
  DailyQueryCollector,
  DailyReading,
  KnownRun,
  QueryMeasure,
  TemplateRunCollector,
} from '../collectors/types';
import { aggregateReadings, median } from '../domain/aggregate';
import { countRun } from '../domain/counting';
import { daysCoveredBy, latestInterval } from '../domain/coverage';
import { dayInZone, daysOf, periodEnding } from '../domain/time';
import {
  DatabaseStore,
  SourceOutcome,
  SourceRunStatus,
} from '../store/DatabaseStore';

const BUILTIN_IDS = ['time-saved', 'template-runs', 'run-duration'] as const;
type BuiltinId = (typeof BUILTIN_IDS)[number];

type QuerySourceId = 'prometheus' | 'loki';
/** The query sources in the order a collection records them. */
const QUERY_SOURCES: readonly QuerySourceId[] = ['prometheus', 'loki'];

function isBuiltinId(id: string): id is BuiltinId {
  return BUILTIN_IDS.some(builtin => builtin === id);
}

const NOT_COLLECTED_YET: MeasureReading = {
  status: 'no-data',
  reason: 'not collected yet',
};

const NOT_COLLECTED_DAY: MeasureReading = {
  status: 'no-data',
  reason: 'not collected',
};

const NO_ESTIMATE_REASON = `no completed run has a time estimate; add the ${TIME_SAVED_ANNOTATION} annotation to the template`;

const NEVER_ABORTED = new AbortController().signal;

export interface PlatformValueServiceOptions {
  store: DatabaseStore;
  config: PlatformValueConfig;
  runCollector: TemplateRunCollector;
  queryCollector: DailyQueryCollector;
  logger: LoggerService;
  /** Starts a collection now, outside the schedule. */
  trigger: () => Promise<void>;
  now?: () => Date;
}

export class PlatformValueService {
  readonly #store: DatabaseStore;
  readonly #config: PlatformValueConfig;
  readonly #runCollector: TemplateRunCollector;
  readonly #queryCollector: DailyQueryCollector;
  readonly #logger: LoggerService;
  readonly #trigger: () => Promise<void>;
  readonly #now: () => Date;

  constructor(options: PlatformValueServiceOptions) {
    this.#store = options.store;
    this.#config = options.config;
    this.#runCollector = options.runCollector;
    this.#queryCollector = options.queryCollector;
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
    await this.#collectRuns(today, at, signal);
    await this.#collectReadings(today, at, signal);
  }

  async triggerCollection(): Promise<void> {
    await this.#trigger();
  }

  async getSummary(days: number): Promise<ValueSummary> {
    const period = this.#periodOf(days);
    const statuses = await this.#store.getSourceStatuses();
    const covered = this.#coveredDays(period, statuses);
    const runs = await this.#store.getRuns(period);
    const periodDays = daysOf(period);
    const daysInPeriod = periodDays.length;

    const measures: MeasureSummary[] = [];
    for (const measure of this.#allMeasures()) {
      if (isBuiltinId(measure.id)) {
        const points = builtinPoints(measure.id, periodDays, covered, runs);
        measures.push({
          ...definitionOf(measure),
          reading: summaryReading(measure.id, runs, covered),
          daysWithData: countOk(points),
          daysInPeriod,
        });
      } else {
        const points = await this.#queryPoints(measure, period);
        const { reading, daysWithData } = aggregateReadings(
          points.map(point => point.reading),
          measure.aggregation,
        );
        measures.push({
          ...definitionOf(measure),
          reading,
          daysWithData,
          daysInPeriod,
        });
      }
    }

    return {
      period,
      timeZone: this.#config.timeZone,
      measures,
      headlines: this.#config.headlines,
      sources: this.#sourceStatuses(statuses),
    };
  }

  async getSeries(measureId: string, days: number): Promise<MeasureSeries> {
    const measure = this.#allMeasures().find(
      candidate => candidate.id === measureId,
    );
    if (!measure) {
      throw new NotFoundError(`No measure with id '${measureId}'`);
    }
    const period = this.#periodOf(days);
    const points = isBuiltinId(measure.id)
      ? await this.#builtinPoints(measure.id, period)
      : await this.#queryPoints(measure, period);
    return { measure: definitionOf(measure), period, points };
  }

  async getTimeSaved(days: number): Promise<TimeSavedDetail> {
    const period = this.#periodOf(days);
    const covered = this.#coveredDays(
      period,
      await this.#store.getSourceStatuses(),
    );
    const runs = await this.#store.getRuns(period);
    const coveredRuns = runsOnCoveredDays(runs, covered);
    return {
      period,
      total: summaryReading('time-saved', runs, covered),
      excludedGroups: this.#config.excludedGroups,
      templates: templateEstimates(coveredRuns),
      runs: coveredRuns.slice().reverse().map(toTemplateRun),
    };
  }

  #allMeasures(): MeasureDefinition[] {
    return [...BUILTIN_MEASURES, ...this.#config.measures];
  }

  #periodOf(days: number): Period {
    return periodEnding(dayInZone(this.#now(), this.#config.timeZone), days);
  }

  #isConfigured(source: SourceId): boolean {
    if (source === 'scaffolder') {
      return true;
    }
    return this.#config.sources[source] !== undefined;
  }

  /** The days of the period that template runs cover, see daysCoveredBy. */
  #coveredDays(
    period: Period,
    statuses: Map<SourceId, SourceRunStatus>,
  ): string[] {
    return daysCoveredBy(
      statuses.get('scaffolder')?.coverage ?? [],
      period,
      this.#now(),
      this.#config.timeZone,
    );
  }

  #sourceStatuses(statuses: Map<SourceId, SourceRunStatus>): SourceStatus[] {
    return [
      sourceStatus('scaffolder', true, statuses.get('scaffolder')),
      sourceStatus(
        'prometheus',
        this.#isConfigured('prometheus'),
        statuses.get('prometheus'),
      ),
      sourceStatus('loki', this.#isConfigured('loki'), statuses.get('loki')),
    ];
  }

  async #builtinPoints(id: BuiltinId, period: Period): Promise<DailyPoint[]> {
    const covered = this.#coveredDays(
      period,
      await this.#store.getSourceStatuses(),
    );
    return builtinPoints(
      id,
      daysOf(period),
      covered,
      await this.#store.getRuns(period),
    );
  }

  async #queryPoints(
    measure: MeasureDefinition,
    period: Period,
  ): Promise<DailyPoint[]> {
    const stored = new Map(
      (await this.#store.getReadings(measure.id, period)).map(
        ({ day, reading }) => [day, reading] as const,
      ),
    );
    const missing: MeasureReading = {
      status: 'no-data',
      reason: this.#isConfigured(measure.source)
        ? 'not collected'
        : 'source not configured',
    };
    return daysOf(period).map(day => ({
      day,
      reading: stored.get(day) ?? missing,
    }));
  }

  async #collectRuns(
    today: string,
    at: string,
    signal: AbortSignal,
  ): Promise<void> {
    const backfill = periodEnding(today, this.#config.backfillDays);
    try {
      const known = await this.#store.getKnownRuns(backfill);
      const runs = await this.#runCollector.collect(backfill, known, signal);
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
    signal: AbortSignal,
  ): Promise<void> {
    const coveredFrom = periodEnding(today, this.#config.backfillDays).from;
    const failures = new Map<QuerySourceId, string>();
    for (const measure of this.#config.measures) {
      if (!this.#isConfigured(measure.source)) {
        continue;
      }
      const failure = await this.#collectMeasure(measure, today, at, signal);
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
    signal: AbortSignal,
  ): Promise<string | undefined> {
    try {
      const { days, okDays } = await this.#daysToRead(measure.id, today);
      const readings = await this.#queryCollector.readDays(
        toQueryMeasure(measure),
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
 * A run that is already stored keeps the estimate it was stored with, even
 * when that estimate is none. An exclusion decided by the collector stands.
 */
function settle(run: CollectedRun, known: KnownRun | undefined): CollectedRun {
  const frozen =
    known !== undefined
      ? {
          estimateHours: known.estimateHours,
          estimateSource: known.estimateSource,
        }
      : {
          estimateHours: run.estimateHours,
          estimateSource: run.estimateSource,
        };
  if (isExcluded(run)) {
    return { ...run, ...frozen };
  }
  return {
    ...run,
    ...frozen,
    counting: countRun(
      { status: run.status, createdBy: run.createdBy },
      frozen.estimateHours,
      new Set(),
    ),
  };
}

function sourceStatus(
  id: SourceId,
  configured: boolean,
  status: SourceRunStatus | undefined,
): SourceStatus {
  return {
    id,
    configured,
    lastRunAt: status?.lastRunAt,
    lastSuccessAt: status?.lastSuccessAt,
    lastError: status?.lastError,
    coveredFrom: latestInterval(status?.coverage ?? [])?.from,
  };
}

/**
 * The reading of each day of a built-in measure. A day that no collection
 * covered reads as not collected; a covered day reads its own runs.
 */
function builtinPoints(
  id: BuiltinId,
  days: string[],
  covered: string[],
  runs: CollectedRun[],
): DailyPoint[] {
  const coveredSet = new Set(covered);
  const runsByDay = groupBy(runs, run => run.day);
  return days.map(day => ({
    day,
    reading: coveredSet.has(day)
      ? builtinReading(
          id,
          runsByDay.get(day) ?? [],
          'no completed runs that day',
        )
      : NOT_COLLECTED_DAY,
  }));
}

function countOk(points: DailyPoint[]): number {
  return points.filter(point => point.reading.status === 'ok').length;
}

function summaryReading(
  id: BuiltinId,
  runs: CollectedRun[],
  covered: string[],
): MeasureReading {
  if (covered.length === 0) {
    return NOT_COLLECTED_YET;
  }
  return builtinReading(
    id,
    runsOnCoveredDays(runs, covered),
    'no completed runs in the period',
  );
}

function runsOnCoveredDays(
  runs: CollectedRun[],
  covered: string[],
): CollectedRun[] {
  const coveredDays = new Set(covered);
  return runs.filter(run => coveredDays.has(run.day));
}

function builtinReading(
  id: BuiltinId,
  runs: CollectedRun[],
  noCompletedReason: string,
): MeasureReading {
  if (id === 'time-saved') {
    return timeSavedReading(runs);
  }
  if (id === 'template-runs') {
    return { status: 'ok', value: runs.filter(isEligible).length };
  }
  const value = median(
    runs.filter(isEligible).flatMap(run => run.durationMinutes ?? []),
  );
  return value === undefined
    ? { status: 'no-data', reason: noCompletedReason }
    : { status: 'ok', value };
}

function timeSavedReading(runs: CollectedRun[]): MeasureReading {
  const eligible = runs.filter(isEligible);
  if (eligible.length > 0 && eligible.every(run => !run.counting.counted)) {
    return { status: 'no-data', reason: NO_ESTIMATE_REASON };
  }
  return { status: 'ok', value: sumCountedHours(runs) };
}

function isExcluded(run: CollectedRun): boolean {
  return !run.counting.counted && run.counting.reason === 'excluded-user';
}

function isEligible(run: CollectedRun): boolean {
  return run.status === 'completed' && !isExcluded(run);
}

function estimateOf(run: CollectedRun): number | undefined {
  return run.counting.counted ? run.counting.estimateHours : undefined;
}

function sumCountedHours(runs: CollectedRun[]): number {
  return runs.reduce((total, run) => total + (estimateOf(run) ?? 0), 0);
}

function templateEstimates(runs: CollectedRun[]): TemplateEstimate[] {
  const byTemplate = groupBy(runs, run => run.templateRef);
  return [...byTemplate]
    .map(([templateRef, templateRuns]): TemplateEstimate => {
      const newestFirst = templateRuns.slice().reverse();
      const latestEstimated = newestFirst.find(
        run => run.estimateHours !== undefined,
      );
      return {
        templateRef,
        title: newestFirst.find(run => run.templateTitle !== undefined)
          ?.templateTitle,
        estimateHours: latestEstimated?.estimateHours,
        estimateSource: latestEstimated?.estimateSource,
        runs: templateRuns.length,
        countedRuns: templateRuns.filter(run => run.counting.counted).length,
        hours: sumCountedHours(templateRuns),
      };
    })
    .sort(
      (a, b) => b.hours - a.hours || a.templateRef.localeCompare(b.templateRef),
    );
}

function definitionOf(measure: MeasureDefinition): MeasureDefinition {
  return {
    id: measure.id,
    title: measure.title,
    description: measure.description,
    category: measure.category,
    kind: measure.kind,
    unit: measure.unit,
    source: measure.source,
    aggregation: measure.aggregation,
  };
}

function toTemplateRun(run: CollectedRun): TemplateRun {
  return {
    taskId: run.taskId,
    templateRef: run.templateRef,
    templateTitle: run.templateTitle,
    createdBy: run.createdBy,
    status: run.status,
    createdAt: run.createdAt,
    completedAt: run.completedAt,
    durationMinutes: run.durationMinutes,
    counting: run.counting,
  };
}

function toQueryMeasure(measure: ConfiguredMeasure): QueryMeasure {
  return { id: measure.id, source: measure.source, query: measure.query };
}

function firstFailure(readings: DailyReading[]): string | undefined {
  for (const { reading } of readings) {
    if (reading.status === 'error') {
      return reading.message;
    }
  }
  return undefined;
}

function groupBy<T>(items: T[], key: (item: T) => string): Map<string, T[]> {
  const groups = new Map<string, T[]>();
  for (const item of items) {
    const name = key(item);
    groups.set(name, [...(groups.get(name) ?? []), item]);
  }
  return groups;
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
