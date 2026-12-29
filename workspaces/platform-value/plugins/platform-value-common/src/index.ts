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

/**
 * Ends the stored source of an estimate that a run took from its template after
 * it had started. The frontend shows it in the language of the page.
 *
 * @public
 */
export const FILLED_LATER_MARKER =
  "(filled in later, from the template's current estimate)";

/** @public */
export const platformValueReadPermission = createPermission({
  name: 'platform-value.read',
  attributes: { action: 'read' },
});

/** @public */
export const platformValuePermissions = [platformValueReadPermission];

/**
 * The four questions the page answers. Each one is a pillar of the page, and
 * every measure belongs to exactly one.
 *
 * @public
 */
export type MeasureCategory =
  | 'time-saved'
  | 'queue-avoided'
  | 'loss-avoided'
  | 'adoption';

/** The pillars, in the order the page shows them. @public */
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

/**
 * `usd` is an amount in US dollars. An amount in a configured currency carries
 * its ISO 4217 code, such as `{ currency: 'EUR' }`.
 *
 * @public
 */
export type MeasureUnit =
  | 'hours'
  | 'minutes'
  | 'count'
  | 'people'
  | 'percent'
  | 'usd'
  | { currency: string };

/** @public */
export type SourceId = 'scaffolder' | 'prometheus' | 'loki';

/**
 * The measures computed from template runs. Their titles and descriptions are
 * frontend text, looked up by id.
 *
 * @public
 */
export type BuiltinMeasureId =
  | 'time-saved'
  | 'template-runs'
  | 'run-duration'
  | 'runs-without-estimate'
  | 'template-users';

/** @public */
export const BUILTIN_MEASURE_IDS: readonly BuiltinMeasureId[] = [
  'time-saved',
  'template-runs',
  'run-duration',
  'runs-without-estimate',
  'template-users',
];

/**
 * Why a value is missing. The frontend translates each code; the backend never
 * sends a sentence to show.
 *
 * - `not-collected`: no collection covers the day yet, or the day is not over.
 * - `source-not-configured`: the measure reads a source that has no config.
 * - `no-runs`: collected days without an eligible run, for a value that does not
 *   exist on no runs (a median).
 * - `no-estimate`: eligible runs exist and none carries a time estimate.
 * - `empty-result`: the source answered without a number.
 *
 * @public
 */
export type NoDataReason =
  | 'not-collected'
  | 'source-not-configured'
  | 'no-runs'
  | 'no-estimate'
  | 'empty-result';

/**
 * How one value reads. A value that could not be collected is never zero.
 * `outOf` is set only by built-in measures that count part of a whole, such as
 * runs without an estimate out of all eligible runs over the same days.
 * `message` is the source's own diagnostic text; it is not translated.
 *
 * @public
 */
export type MeasureReading =
  | { status: 'ok'; value: number; outOf?: number }
  | { status: 'no-data'; reason: NoDataReason }
  | { status: 'error'; message: string };

/**
 * How the days of a window combine into one value. `distinct` belongs to
 * built-in measures only: the value counts each person once, so the values of
 * smaller windows do not add up to it.
 *
 * @public
 */
export type PeriodAggregation =
  | 'sum'
  | 'avg'
  | 'max'
  | 'last'
  | 'median'
  | 'distinct';

/** @public */
export interface MeasureDefinitionBase {
  category: MeasureCategory;
  kind: MeasureKind;
  unit: MeasureUnit;
  aggregation: PeriodAggregation;
}

/** A measure computed from template runs; the frontend titles it by id. @public */
export interface BuiltinMeasureDefinition extends MeasureDefinitionBase {
  origin: 'builtin';
  id: BuiltinMeasureId;
  source: 'scaffolder';
}

/** A query measure from config; its title and description are shown as written. @public */
export interface ConfiguredMeasureDefinition extends MeasureDefinitionBase {
  origin: 'configured';
  id: string;
  title: string;
  description?: string;
  source: 'prometheus' | 'loki';
}

/** @public */
export type MeasureDefinition =
  | BuiltinMeasureDefinition
  | ConfiguredMeasureDefinition;

/** @public */
export interface Period {
  /** First day, inclusive, as YYYY-MM-DD in the configured time zone. */
  from: string;
  /** Last day, inclusive, as YYYY-MM-DD in the configured time zone. */
  to: string;
}

/**
 * One measure over one window of days: the period, a comparison window, a
 * chart bucket or one template's runs. Every number on the page is one of these.
 *
 * @public
 */
export interface Evaluation {
  reading: MeasureReading;
  /**
   * Days of the window the source read. For a built-in measure, the days a
   * collection covered. For a query measure, the days with a stored answer,
   * including an empty one; an error or an unfinished day is not read.
   */
  collectedDays: number;
  days: number;
}

/** @public */
export interface MeasureResult {
  measure: MeasureDefinition;
  /** The measure over the whole period, today included. */
  period: Evaluation;
}

/**
 * - `complete`: a whole week (or day) inside the period, every day read, and
 *   not holding today.
 * - `partial`: some days read, but the bucket is cut by the period edge, holds
 *   today, or misses days. The chart draws it dashed.
 * - `not-collected`: no day read. The chart leaves it blank; it is never zero.
 *
 * @public
 */
export type BucketState = 'complete' | 'partial' | 'not-collected';

/** One point of a trend: a Monday-based week, or a day, clipped to the period. @public */
export interface Bucket extends Evaluation {
  from: string;
  to: string;
  state: BucketState;
  /** The period edge cuts this week short. Always false for day buckets. */
  clipped: boolean;
  /** The bucket holds today, which is still running. */
  inProgress: boolean;
}

/** @public */
export type ComparisonGap =
  | 'current-incomplete'
  | 'previous-incomplete'
  | 'no-value';

/**
 * The headline against the days just before the period. Both windows leave
 * out today, which is still running: `current` is the period without today and
 * `previous` has the same length, ending the day before the period starts. A
 * comparison is made only when every day of both windows was read.
 *
 * @public
 */
export type Comparison =
  | {
      status: 'ok';
      current: Period;
      previous: Period;
      currentValue: number;
      previousValue: number;
      /** currentValue - previousValue. */
      delta: number;
      /** delta / previousValue; absent when previousValue is 0. */
      ratio?: number;
    }
  | {
      status: 'unavailable';
      reason: ComparisonGap;
      current: Period;
      previous: Period;
    };

/** @public */
export interface HeadlineResult extends MeasureResult {
  comparison: Comparison;
  /** The trend of the headline. */
  buckets: Bucket[];
}

/**
 * One pillar card. A pillar is connected when its headline measure reads a
 * configured source.
 *
 * @public
 */
export type PillarView =
  | {
      pillar: MeasureCategory;
      state: 'connected';
      headline: HeadlineResult;
      /** Up to two measures shown under the headline, in config order. */
      supporting: MeasureResult[];
      /** The pillar's other measures. */
      more: MeasureResult[];
    }
  | {
      pillar: MeasureCategory;
      state: 'not-connected';
      /** `no-measure`: no measure of the pillar exists. */
      reason: 'no-measure' | 'source-not-configured';
      /** The pillar's measures, so the page can say which source each one needs. */
      measures: MeasureResult[];
    };

/**
 * One template over the period. Every value is the matching built-in measure
 * over this template's runs, so a column of a sum measure adds up to the
 * card.
 *
 * @public
 */
export interface TemplateRow {
  templateRef: string;
  title?: string;
  /** The estimate of the newest run of the template that had one. */
  estimateHours?: number;
  estimateSource?: string;
  values: Record<BuiltinMeasureId, MeasureReading>;
}

/**
 * - `failing`: the last collection failed (`lastError` says why).
 * - `never-collected`: no collection has succeeded yet.
 * - `stale`: the last success is older than twice the collection interval.
 *
 * @public
 */
export type SourceState =
  | 'up-to-date'
  | 'stale'
  | 'failing'
  | 'never-collected'
  | 'not-configured';

/** @public */
export interface SourceStatus {
  id: SourceId;
  state: SourceState;
  lastRunAt?: string;
  lastSuccessAt?: string;
  /** The source's own diagnostic text; it is not translated. */
  lastError?: string;
  /**
   * First day, YYYY-MM-DD, of the coverage interval that holds the latest
   * successful collection. Days outside the covered intervals have no data
   * from this source.
   */
  coveredFrom?: string;
  measureIds: string[];
}

/** @public */
export interface CollectionReport {
  /**
   * The worst state among configured sources, in the order failing, stale,
   * never-collected, up-to-date.
   */
  state: Exclude<SourceState, 'not-configured'>;
  configuredSources: number;
  totalSources: number;
  /** The newest successful collection of any source. */
  lastSuccessAt?: string;
  sources: SourceStatus[];
}

/** Everything the Value tab shows, read in one pass. @public */
export interface ValueOverview {
  /** The last `days` days, today included. */
  period: Period;
  today: string;
  timeZone: string;
  /** `day` for periods of up to 14 days, `week` otherwise. */
  granularity: 'day' | 'week';
  /** Always the four pillars, in MEASURE_CATEGORIES order. */
  pillars: PillarView[];
  /** Templates with at least one eligible run in the period, by templateRef. */
  templates: TemplateRow[];
  rules: { excludedGroups: string[]; excludedUsers: string[] };
  collection: CollectionReport;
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
