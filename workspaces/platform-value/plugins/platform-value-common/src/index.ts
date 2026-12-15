/**
 * Shared types and permissions for the platform value plugins.
 *
 * @packageDocumentation
 */

import { createPermission } from '@backstage/plugin-permission-common';

/** @public */
export const PLATFORM_VALUE_PLUGIN_ID = 'platform-value';

/**
 * Template annotation holding the estimated time one run of the template saves,
 * as an ISO 8601 duration such as `PT45H`. It is not `backstage.io/time-saved`,
 * so Adoption Insights does not show a second, differently counted figure.
 *
 * @public
 */
export const TIME_SAVED_ANNOTATION = 'veecode.io/time-saved';

/**
 * Template annotation naming where the estimate came from and who owns it.
 *
 * @public
 */
export const TIME_SAVED_SOURCE_ANNOTATION = 'veecode.io/time-saved-source';

/** @public */
export const platformValueReadPermission = createPermission({
  name: 'platform-value.read',
  attributes: { action: 'read' },
});

/** @public */
export const platformValuePermissions = [platformValueReadPermission];

/**
 * The four questions the page answers.
 *
 * @public
 */
export type MeasureCategory =
  | 'time-saved'
  | 'queue-avoided'
  | 'loss-avoided'
  | 'adoption';

/** @public */
export const MEASURE_CATEGORIES: readonly MeasureCategory[] = [
  'time-saved',
  'queue-avoided',
  'loss-avoided',
  'adoption',
];

/**
 * `measured` comes straight from a system; `estimated` multiplies a measured
 * count by an estimate someone owns.
 *
 * @public
 */
export type MeasureKind = 'measured' | 'estimated';

/** @public */
export type MeasureUnit =
  | 'hours'
  | 'minutes'
  | 'count'
  | 'people'
  | 'percent'
  | 'usd';

/** @public */
export type SourceId = 'scaffolder' | 'prometheus' | 'loki';

/**
 * How one value reads. A value that could not be collected is never zero.
 *
 * @public
 */
export type MeasureReading =
  | { status: 'ok'; value: number }
  | { status: 'no-data'; reason: string }
  | { status: 'error'; message: string };

/**
 * How daily values combine into a value for a period.
 *
 * @public
 */
export type PeriodAggregation = 'sum' | 'avg' | 'max' | 'last' | 'median';

/** @public */
export interface MeasureDefinition {
  id: string;
  title: string;
  description?: string;
  category: MeasureCategory;
  kind: MeasureKind;
  unit: MeasureUnit;
  source: SourceId;
  aggregation: PeriodAggregation;
}

/** @public */
export interface MeasureSummary extends MeasureDefinition {
  reading: MeasureReading;
  daysWithData: number;
  daysInPeriod: number;
}

/** @public */
export interface SourceStatus {
  id: SourceId;
  configured: boolean;
  lastRunAt?: string;
  lastSuccessAt?: string;
  lastError?: string;
  /**
   * First day, YYYY-MM-DD, of the coverage interval that holds the latest
   * successful collection. Days outside the covered intervals have no data
   * from this source.
   */
  coveredFrom?: string;
}

/** @public */
export interface Period {
  /** First day, inclusive, as YYYY-MM-DD in the configured time zone. */
  from: string;
  /** Last day, inclusive, as YYYY-MM-DD in the configured time zone. */
  to: string;
}

/** @public */
export interface ValueSummary {
  period: Period;
  timeZone: string;
  measures: MeasureSummary[];
  /** The measure each category shows in its headline card. */
  headlines: Partial<Record<MeasureCategory, string>>;
  sources: SourceStatus[];
}

/** @public */
export interface DailyPoint {
  day: string;
  reading: MeasureReading;
}

/** @public */
export interface MeasureSeries {
  measure: MeasureDefinition;
  period: Period;
  points: DailyPoint[];
}

/**
 * Why a template run does or does not add time saved.
 *
 * @public
 */
export type RunCounting =
  | { counted: true; estimateHours: number }
  | {
      counted: false;
      reason: 'not-completed' | 'excluded-user' | 'no-estimate';
    };

/** @public */
export interface TemplateRun {
  taskId: string;
  templateRef: string;
  templateTitle?: string;
  createdBy: string;
  status: string;
  createdAt: string;
  completedAt?: string;
  durationMinutes?: number;
  counting: RunCounting;
}

/** @public */
export interface TemplateEstimate {
  templateRef: string;
  title?: string;
  estimateHours?: number;
  estimateSource?: string;
  runs: number;
  countedRuns: number;
  hours: number;
}

/** @public */
export interface TimeSavedDetail {
  period: Period;
  /** The same reading as the time-saved measure in the summary. */
  total: MeasureReading;
  excludedGroups: string[];
  templates: TemplateEstimate[];
  runs: TemplateRun[];
}
