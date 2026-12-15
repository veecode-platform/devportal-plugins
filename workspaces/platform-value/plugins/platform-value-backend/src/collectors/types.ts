import {
  MeasureReading,
  Period,
  TemplateRun,
} from '@veecode-platform/backstage-plugin-platform-value-common';

/** A template run as collected, with the local day it belongs to. */
export interface CollectedRun extends TemplateRun {
  /** Day of `createdAt` in the configured time zone, YYYY-MM-DD. */
  day: string;
  /** Where the estimate came from, frozen when the run was first collected. */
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
  /** Runs created on the days of `period`. */
  collect(
    period: Period,
    known: ReadonlyMap<string, KnownRun>,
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
  /** One reading per day, evaluated at the end of each day. */
  readDays(measure: QueryMeasure, days: string[]): Promise<DailyReading[]>;
}
