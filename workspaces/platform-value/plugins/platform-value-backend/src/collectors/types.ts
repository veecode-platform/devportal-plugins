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
   * The template's estimate for this run, whether or not the run counts. It is
   * frozen when the run is first collected, so a run that completes later
   * keeps the estimate it started with.
   */
  estimateHours?: number;
  /** Where the estimate came from, frozen with it. */
  estimateSource?: string;
}

/** What the store already knows about a run, to skip refetching its events. */
export interface KnownRun {
  status: string;
  completedAt?: string;
  /** The estimate frozen at first collection; a later annotation change does not rewrite it. */
  estimateHours?: number;
  estimateSource?: string;
}

export interface TemplateRunCollector {
  /** Runs created on the days of `period`. Throws once `signal` aborts. */
  collect(
    period: Period,
    known: ReadonlyMap<string, KnownRun>,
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
