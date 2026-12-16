import path from 'node:path';
import type { Knex } from 'knex';
import { DatabaseService } from '@backstage/backend-plugin-api';
import {
  MeasureReading,
  NoDataReason,
  Period,
  RunCounting,
  SourceId,
} from '@veecode-platform/backstage-plugin-platform-value-common';
import { z } from 'zod/v3';
import { CollectedRun, DailyReading, KnownRun } from '../collectors/types';
import { TERMINAL_RUN_STATUSES } from '../domain/counting';
import { addCoverage, CoverageInterval } from '../domain/coverage';

const RUNS = 'platform_value_template_run';
const READINGS = 'platform_value_daily_reading';
const SOURCES = 'platform_value_source_status';
const COVERAGE = 'platform_value_source_coverage';

/** Rows per insert; keeps every statement under SQLite's bound-parameter limit. */
const CHUNK_SIZE = 500;

const TERMINAL_PLACEHOLDERS = TERMINAL_RUN_STATUSES.map(() => '?').join(', ');

const runRow = z.object({
  task_id: z.string(),
  day: z.string(),
  template_ref: z.string(),
  template_title: z.string().nullable(),
  created_by: z.string(),
  status: z.string(),
  created_at: z.string(),
  completed_at: z.string().nullable(),
  duration_minutes: z.number().nullable(),
  // SQLite returns booleans as 0 and 1.
  counted: z
    .union([z.boolean(), z.literal(0), z.literal(1)])
    .transform(value => value === true || value === 1),
  not_counted_reason: z
    .enum(['not-completed', 'excluded-user', 'no-estimate'])
    .nullable(),
  estimate_hours: z.number().nullable(),
  estimate_source: z.string().nullable(),
  collected_at: z.string(),
});
type RunRow = z.infer<typeof runRow>;

const knownRunRow = z.object({
  task_id: z.string(),
  status: z.string(),
  completed_at: z.string().nullable(),
  estimate_hours: z.number().nullable(),
  estimate_source: z.string().nullable(),
  not_counted_reason: z.string().nullable(),
});

const readingRow = z.object({
  day: z.string(),
  status: z.enum(['ok', 'no-data', 'error']),
  value: z.number().nullable(),
  reason: z.string().nullable(),
});
type ReadingRow = z.infer<typeof readingRow>;

const sourceRow = z.object({
  source: z.enum(['scaffolder', 'prometheus', 'loki']),
  last_run_at: z.string().nullable(),
  last_success_at: z.string().nullable(),
  last_error: z.string().nullable(),
});

const coverageRow = z.object({
  source_id: z.string(),
  from_day: z.string(),
  through_at: z.string(),
});

/**
 * The outcome of one collection of a source. A successful collection that read
 * days has `coveredFrom`, the first day it read; the days run through the time
 * it ran. One that read no days has no `coveredFrom` and adds no coverage.
 */
export type SourceOutcome =
  | { ok: true; coveredFrom?: string }
  | { ok: false; error: string };

export interface SourceRunStatus {
  lastRunAt?: string;
  lastSuccessAt?: string;
  lastError?: string;
  /** The merged intervals of the days the source's successful collections read. */
  coverage: CoverageInterval[];
}

function chunks<T>(items: T[]): T[][] {
  const result: T[][] = [];
  for (let start = 0; start < items.length; start += CHUNK_SIZE) {
    result.push(items.slice(start, start + CHUNK_SIZE));
  }
  return result;
}

function toCounting(row: RunRow): RunCounting {
  if (row.counted) {
    if (row.estimate_hours === null) {
      throw new Error(`Run ${row.task_id} is counted without an estimate`);
    }
    return { counted: true, estimateHours: row.estimate_hours };
  }
  if (row.not_counted_reason === null) {
    throw new Error(`Run ${row.task_id} is not counted without a reason`);
  }
  return { counted: false, reason: row.not_counted_reason };
}

function toRun(row: RunRow): CollectedRun {
  return {
    taskId: row.task_id,
    day: row.day,
    templateRef: row.template_ref,
    templateTitle: row.template_title ?? undefined,
    createdBy: row.created_by,
    status: row.status,
    createdAt: row.created_at,
    completedAt: row.completed_at ?? undefined,
    durationMinutes: row.duration_minutes ?? undefined,
    counting: toCounting(row),
    estimateHours: row.estimate_hours ?? undefined,
    estimateSource: row.estimate_source ?? undefined,
  };
}

function toRunRow(run: CollectedRun, collectedAt: string) {
  const { counting } = run;
  return {
    task_id: run.taskId,
    day: run.day,
    template_ref: run.templateRef,
    template_title: run.templateTitle ?? null,
    created_by: run.createdBy,
    status: run.status,
    created_at: run.createdAt,
    completed_at: run.completedAt ?? null,
    duration_minutes: run.durationMinutes ?? null,
    counted: counting.counted,
    not_counted_reason: counting.counted ? null : counting.reason,
    estimate_hours: run.estimateHours ?? null,
    estimate_source: run.estimateSource ?? null,
    collected_at: collectedAt,
  };
}

const NO_DATA_REASON_CODES = new Set<string>([
  'not-collected',
  'source-not-configured',
  'no-runs',
  'no-estimate',
  'empty-result',
]);

function isNoDataReason(stored: string): stored is NoDataReason {
  return NO_DATA_REASON_CODES.has(stored);
}

const LEGACY_NOT_CONFIGURED_TEXT = 'source not configured';
const LEGACY_EMPTY_RESULT_PREFIX = 'the query returned ';

function toNoDataReason(stored: string | null): NoDataReason {
  if (stored !== null && isNoDataReason(stored)) {
    return stored;
  }
  if (stored === LEGACY_NOT_CONFIGURED_TEXT) {
    return 'source-not-configured';
  }
  if (stored !== null && stored.startsWith(LEGACY_EMPTY_RESULT_PREFIX)) {
    return 'empty-result';
  }
  return 'not-collected';
}

function toReading(row: ReadingRow): MeasureReading {
  if (row.status === 'ok') {
    if (row.value === null) {
      throw new Error(`Reading for ${row.day} is ok without a value`);
    }
    return { status: 'ok', value: row.value };
  }
  if (row.status === 'no-data') {
    return { status: 'no-data', reason: toNoDataReason(row.reason) };
  }
  return { status: 'error', message: row.reason ?? '' };
}

function readingReason(reading: MeasureReading): string | null {
  if (reading.status === 'ok') {
    return null;
  }
  return reading.status === 'no-data' ? reading.reason : reading.message;
}

function toReadingRow(
  measureId: string,
  { day, reading }: DailyReading,
  collectedAt: string,
) {
  return {
    measure_id: measureId,
    day,
    status: reading.status,
    value: reading.status === 'ok' ? reading.value : null,
    reason: readingReason(reading),
    collected_at: collectedAt,
  };
}

export class DatabaseStore {
  readonly #db: Knex;
  readonly #timeZone: string;

  static async create(options: {
    database: DatabaseService;
    /** IANA time zone that decides which day each coverage interval starts and ends on. */
    timeZone: string;
    skipMigrations?: boolean;
  }): Promise<DatabaseStore> {
    const db = await options.database.getClient();
    if (!options.database.migrations?.skip && !options.skipMigrations) {
      await db.migrate.latest({
        // resolvePackagePath looks the package up by name, and the dynamic
        // export renames it, so the migrations are located relative to this file.
        // eslint-disable-next-line no-restricted-syntax
        directory: path.resolve(__dirname, '..', '..', 'migrations'),
      });
    }
    return new DatabaseStore(db, options.timeZone);
  }

  private constructor(db: Knex, timeZone: string) {
    this.#db = db;
    this.#timeZone = timeZone;
  }

  async upsertRuns(runs: CollectedRun[], collectedAt: string): Promise<void> {
    // SQLite rejects a second change to one row within a single upsert, so
    // the last occurrence of a task wins.
    const unique = [...new Map(runs.map(run => [run.taskId, run])).values()];
    if (unique.length === 0) {
      return;
    }
    const rows = unique.map(run => toRunRow(run, collectedAt));
    // A collection can stall and finish after a newer one has stored the same
    // task. The stored row stays when it was collected later, and when it has
    // finished while this write has not.
    await this.#db.transaction(async trx => {
      for (const chunk of chunks(rows)) {
        await trx(RUNS)
          .insert(chunk)
          .onConflict('task_id')
          .merge()
          .whereRaw(
            `NOT (${RUNS}.collected_at > excluded.collected_at OR (${RUNS}.status IN (${TERMINAL_PLACEHOLDERS}) AND excluded.status NOT IN (${TERMINAL_PLACEHOLDERS})))`,
            [...TERMINAL_RUN_STATUSES, ...TERMINAL_RUN_STATUSES],
          );
      }
    });
  }

  async getRuns(period: Period): Promise<CollectedRun[]> {
    const rows = await this.#db(RUNS)
      .whereBetween('day', [period.from, period.to])
      .orderBy('created_at')
      .orderBy('task_id');
    return z.array(runRow).parse(rows).map(toRun);
  }

  async getKnownRuns(period: Period): Promise<Map<string, KnownRun>> {
    const rows = z
      .array(knownRunRow)
      .parse(
        await this.#db(RUNS)
          .select(
            'task_id',
            'status',
            'completed_at',
            'estimate_hours',
            'estimate_source',
            'not_counted_reason',
          )
          .whereBetween('day', [period.from, period.to]),
      );
    return new Map<string, KnownRun>(
      rows.map(row => [
        row.task_id,
        {
          status: row.status,
          completedAt: row.completed_at ?? undefined,
          estimateHours: row.estimate_hours ?? undefined,
          estimateSource: row.estimate_source ?? undefined,
          excluded: row.not_counted_reason === 'excluded-user',
        },
      ]),
    );
  }

  async upsertReadings(
    measureId: string,
    readings: DailyReading[],
    collectedAt: string,
  ): Promise<void> {
    if (readings.length === 0) {
      return;
    }
    const rows = readings.map(reading =>
      toReadingRow(measureId, reading, collectedAt),
    );
    // As for runs: a stored reading that a later collection wrote stays.
    await this.#db.transaction(async trx => {
      for (const chunk of chunks(rows)) {
        await trx(READINGS)
          .insert(chunk)
          .onConflict(['measure_id', 'day'])
          .merge()
          .whereRaw(`${READINGS}.collected_at <= excluded.collected_at`);
      }
    });
  }

  async getReadings(
    measureId: string,
    period: Period,
  ): Promise<DailyReading[]> {
    const rows = z
      .array(readingRow)
      .parse(
        await this.#db(READINGS)
          .select('day', 'status', 'value', 'reason')
          .where('measure_id', measureId)
          .whereBetween('day', [period.from, period.to])
          .orderBy('day'),
      );
    return rows.map(row => ({ day: row.day, reading: toReading(row) }));
  }

  async recordSourceRun(
    source: SourceId,
    outcome: SourceOutcome,
    at: string,
  ): Promise<void> {
    await this.#db.transaction(async trx => {
      const update = outcome.ok
        ? { last_run_at: at, last_success_at: at, last_error: null }
        : { last_run_at: at, last_error: outcome.error };
      // The status row is written first: PostgreSQL locks it for this
      // transaction, so collections of one source take turns. An outcome older
      // than the stored last run is superseded and changes nothing.
      await trx(SOURCES)
        .insert({
          source,
          last_run_at: at,
          last_success_at: outcome.ok ? at : null,
          last_error: outcome.ok ? null : outcome.error,
        })
        .onConflict('source')
        .merge(update)
        .whereRaw(
          `${SOURCES}.last_run_at IS NULL OR ${SOURCES}.last_run_at <= ?`,
          [at],
        );
      const latest = z
        .object({ last_run_at: z.string() })
        .parse(
          await trx(SOURCES)
            .select('last_run_at')
            .where('source', source)
            .first(),
        );
      if (
        outcome.ok &&
        outcome.coveredFrom !== undefined &&
        latest.last_run_at === at
      ) {
        await this.#recordCoverage(trx, source, {
          from: outcome.coveredFrom,
          through: at,
        });
      }
    });
  }

  async #recordCoverage(
    trx: Knex.Transaction,
    source: SourceId,
    collected: CoverageInterval,
  ): Promise<void> {
    const stored = z
      .array(coverageRow)
      .parse(
        await trx(COVERAGE)
          .select('source_id', 'from_day', 'through_at')
          .where('source_id', source),
      )
      .map(row => ({ from: row.from_day, through: row.through_at }));
    const merged = addCoverage(stored, collected, this.#timeZone);
    await trx(COVERAGE).where('source_id', source).delete();
    await trx(COVERAGE).insert(
      merged.map(interval => ({
        source_id: source,
        from_day: interval.from,
        through_at: interval.through,
      })),
    );
  }

  async getSourceStatuses(): Promise<Map<SourceId, SourceRunStatus>> {
    const rows = z
      .array(sourceRow)
      .parse(
        await this.#db(SOURCES).select(
          'source',
          'last_run_at',
          'last_success_at',
          'last_error',
        ),
      );
    const coverage = z
      .array(coverageRow)
      .parse(
        await this.#db(COVERAGE)
          .select('source_id', 'from_day', 'through_at')
          .orderBy('from_day'),
      );
    const intervalsBySource = new Map<string, CoverageInterval[]>();
    for (const row of coverage) {
      intervalsBySource.set(row.source_id, [
        ...(intervalsBySource.get(row.source_id) ?? []),
        { from: row.from_day, through: row.through_at },
      ]);
    }
    return new Map<SourceId, SourceRunStatus>(
      rows.map((row): [SourceId, SourceRunStatus] => [
        row.source,
        {
          lastRunAt: row.last_run_at ?? undefined,
          lastSuccessAt: row.last_success_at ?? undefined,
          lastError: row.last_error ?? undefined,
          coverage: intervalsBySource.get(row.source) ?? [],
        },
      ]),
    );
  }
}
