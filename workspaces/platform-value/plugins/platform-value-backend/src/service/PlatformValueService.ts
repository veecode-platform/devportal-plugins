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
import { dayInZone, daysOf, periodEnding } from '../domain/time';
import {
  DatabaseStore,
  SourceOutcome,
  SourceRunStatus,
} from '../store/DatabaseStore';

const BUILTIN_IDS = ['time-saved', 'template-runs', 'run-duration'] as const;
type BuiltinId = (typeof BUILTIN_IDS)[number];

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

  /** Collects every source. It never throws: a failure is recorded per source. */
  async collect(): Promise<void> {
    const now = this.#now();
    const today = dayInZone(now, this.#config.timeZone);
    const at = now.toISOString();
    await this.#collectRuns(today, at);
    await this.#collectReadings(today, at);
  }

  async triggerCollection(): Promise<void> {
    await this.#trigger();
  }

  async getSummary(days: number): Promise<ValueSummary> {
    const period = this.#periodOf(days);
    const statuses = await this.#store.getSourceStatuses();
    const covered = this.#coveredDays(period, statuses);
    const runs = await this.#store.getRuns(period);
    const daysInPeriod = daysOf(period).length;

    const measures: MeasureSummary[] = [];
    for (const measure of this.#allMeasures()) {
      if (isBuiltinId(measure.id)) {
        const reading = summaryReading(measure.id, runs, covered);
        measures.push({
          ...definitionOf(measure),
          reading,
          daysWithData: reading.status === 'ok' ? covered.length : 0,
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
    return {
      period,
      total: summaryReading('time-saved', runs, covered),
      excludedGroups: this.#config.excludedGroups,
      templates: templateEstimates(runs),
      runs: runs.slice().reverse().map(toTemplateRun),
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

  /**
   * The days of the period that the template runs cover: from the first day
   * of the collections to the day of the last successful one.
   */
  #coveredDays(
    period: Period,
    statuses: Map<SourceId, SourceRunStatus>,
  ): string[] {
    const scaffolder = statuses.get('scaffolder');
    const coveredFrom = scaffolder?.coveredFrom;
    if (scaffolder?.lastSuccessAt === undefined || coveredFrom === undefined) {
      return [];
    }
    const coveredTo = dayInZone(
      scaffolder.lastSuccessAt,
      this.#config.timeZone,
    );
    return daysOf(period).filter(day => day >= coveredFrom && day <= coveredTo);
  }

  #sourceStatuses(statuses: Map<SourceId, SourceRunStatus>): SourceStatus[] {
    return [
      { id: 'scaffolder', configured: true, ...statuses.get('scaffolder') },
      {
        id: 'prometheus',
        configured: this.#isConfigured('prometheus'),
        ...statuses.get('prometheus'),
      },
      {
        id: 'loki',
        configured: this.#isConfigured('loki'),
        ...statuses.get('loki'),
      },
    ];
  }

  async #builtinPoints(id: BuiltinId, period: Period): Promise<DailyPoint[]> {
    const covered = new Set(
      this.#coveredDays(period, await this.#store.getSourceStatuses()),
    );
    const runsByDay = groupBy(
      await this.#store.getRuns(period),
      run => run.day,
    );
    return daysOf(period).map(day => ({
      day,
      reading: covered.has(day)
        ? builtinReading(
            id,
            runsByDay.get(day) ?? [],
            'no completed runs that day',
          )
        : NOT_COLLECTED_DAY,
    }));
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

  async #collectRuns(today: string, at: string): Promise<void> {
    const backfill = periodEnding(today, this.#config.backfillDays);
    try {
      const known = await this.#store.getKnownRuns(backfill);
      const runs = await this.#runCollector.collect(backfill, known);
      await this.#store.upsertRuns(
        runs.map(run => settle(run, known.get(run.taskId))),
        at,
      );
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

  async #collectReadings(today: string, at: string): Promise<void> {
    const coveredFrom = periodEnding(today, this.#config.backfillDays).from;
    const attempted = new Set<'prometheus' | 'loki'>();
    const failures = new Map<'prometheus' | 'loki', string>();
    for (const measure of this.#config.measures) {
      if (!this.#isConfigured(measure.source)) {
        continue;
      }
      attempted.add(measure.source);
      const failure = await this.#collectMeasure(measure, today, at);
      if (failure !== undefined && !failures.has(measure.source)) {
        failures.set(measure.source, failure);
      }
    }
    for (const source of attempted) {
      const failure = failures.get(source);
      await this.#record(
        source,
        failure === undefined
          ? { ok: true, coveredFrom }
          : { ok: false, error: failure },
        at,
      );
    }
  }

  /** Returns the failure message, or undefined when every day was read. */
  async #collectMeasure(
    measure: ConfiguredMeasure,
    today: string,
    at: string,
  ): Promise<string | undefined> {
    try {
      const readings = await this.#queryCollector.readDays(
        toQueryMeasure(measure),
        await this.#daysToRead(measure.id, today),
      );
      await this.#store.upsertReadings(measure.id, readings, at);
      return firstFailure(readings);
    } catch (error) {
      const message = errorMessage(error);
      this.#logger.error(`Reading ${measure.id} failed: ${message}`);
      return message;
    }
  }

  /**
   * The lookback days, plus each backfill day that has no data yet or whose
   * last read failed, so an outage during the first backfill is retried.
   */
  async #daysToRead(measureId: string, today: string): Promise<string[]> {
    const backfill = periodEnding(today, this.#config.backfillDays);
    const withData = new Set(
      (await this.#store.getReadings(measureId, backfill))
        .filter(({ reading }) => reading.status === 'ok')
        .map(({ day }) => day),
    );
    const unread = daysOf(backfill).filter(day => !withData.has(day));
    const lookback = daysOf(periodEnding(today, this.#config.lookbackDays));
    return [...new Set([...lookback, ...unread])].sort();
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
 * A frozen estimate wins over the one the collector read today, so a later
 * annotation change never rewrites history. An exclusion decided by the
 * collector stands.
 */
function settle(run: CollectedRun, known: KnownRun | undefined): CollectedRun {
  const frozen =
    known?.estimateHours !== undefined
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

function summaryReading(
  id: BuiltinId,
  runs: CollectedRun[],
  covered: string[],
): MeasureReading {
  if (covered.length === 0) {
    return NOT_COLLECTED_YET;
  }
  const coveredDays = new Set(covered);
  return builtinReading(
    id,
    runs.filter(run => coveredDays.has(run.day)),
    'no completed runs in the period',
  );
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
