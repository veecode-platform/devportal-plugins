import {
  MeasureReading,
  Period,
  TemplateRun,
} from '@veecode-platform/backstage-plugin-platform-value-common';

export const UNKNOWN_CREATOR = 'unknown';

/** A template run as collected, with the local day it belongs to. */
export interface CollectedRun extends TemplateRun {
  /** Day of `createdAt` in the configured time zone, YYYY-MM-DD. */
  day: string;
  /**
   * The template's estimate for this run, whether or not the run counts. Once
   * stored it stays, so a run that completes later keeps the estimate it had.
   * A run stored without one takes the current template's on a later collection.
   */
  estimateHours?: number;
  /** Where the estimate came from, stored with it. */
  estimateSource?: string;
}

/** What the store already knows about a run, to skip refetching its events. */
export interface KnownRun {
  status: string;
  completedAt?: string;
  /** The estimate stored with the run; a later annotation change does not rewrite it. */
  estimateHours?: number;
  estimateSource?: string;
  /** Whether the run was stored as started by an excluded user. */
  excluded: boolean;
}

export interface TemplateRunCollector {
  /**
   * Runs created on the days of `period`; runs started by `excludedUsers`
   * (lowercase entity refs) do not count. Throws once `signal` aborts.
   */
  collect(
    period: Period,
    known: ReadonlyMap<string, KnownRun>,
    excludedUsers: ReadonlySet<string>,
    signal: AbortSignal,
  ): Promise<CollectedRun[]>;
}

export interface QueryMeasure {
  id: string;
  source: 'prometheus' | 'loki';
  query: string;
}

export interface DailyReading {
  day: string;
  reading: MeasureReading;
}

export interface DailyQueryCollector {
  /** One reading per day, evaluated at the end of each day. Throws once `signal` aborts. */
  readDays(
    measure: QueryMeasure,
    days: string[],
    signal: AbortSignal,
  ): Promise<DailyReading[]>;
}
