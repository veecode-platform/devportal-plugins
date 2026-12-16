import {
  BucketState,
  BuiltinMeasureDefinition,
  BuiltinMeasureId,
  Bucket,
  Comparison,
  ComparisonGap,
  ConfiguredMeasureDefinition,
  Evaluation,
  MeasureDefinition,
  MeasureReading,
  Period,
  SourceId,
  TemplateRow,
} from '@veecode-platform/backstage-plugin-platform-value-common';
import { CollectedRun } from '../collectors/types';
import { aggregateReadings, NOT_COLLECTED } from './aggregate';
import { BUILTINS } from './builtins';
import { addDays, daysOf } from './time';
import { comparisonWindows, Granularity } from './windows';

export interface EvaluationData {
  covered: ReadonlySet<string>;
  runs: readonly CollectedRun[];
  readings: ReadonlyMap<string, ReadonlyMap<string, MeasureReading>>;
  isConfigured(source: SourceId): boolean;
}

const SOURCE_NOT_CONFIGURED: MeasureReading = {
  status: 'no-data',
  reason: 'source-not-configured',
};

export function evaluate(
  measure: MeasureDefinition,
  window: Period,
  data: EvaluationData,
): Evaluation {
  const days = daysOf(window);
  return measure.origin === 'builtin'
    ? evaluateBuiltin(measure, days, data)
    : evaluateConfigured(measure, days, data);
}

export function evaluateBucket(
  measure: MeasureDefinition,
  window: Period,
  data: EvaluationData,
  context: { today: string; granularity: Granularity },
): Bucket {
  const evaluation = evaluate(measure, window, data);
  const clipped = context.granularity === 'week' && evaluation.days < 7;
  const inProgress = window.to >= context.today;
  return {
    ...evaluation,
    from: window.from,
    to: window.to,
    clipped,
    inProgress,
    state: bucketState(evaluation, clipped, inProgress),
  };
}

export function compare(
  measure: MeasureDefinition,
  period: Period,
  today: string,
  data: EvaluationData,
): Comparison {
  const windows = comparisonWindows(period, today);
  if (windows === undefined) {
    const dayBefore = addDays(period.from, -1);
    return unavailable('current-incomplete', period, {
      from: dayBefore,
      to: dayBefore,
    });
  }
  const { current, previous } = windows;
  const currentEvaluation = evaluate(measure, current, data);
  const previousEvaluation = evaluate(measure, previous, data);
  if (currentEvaluation.collectedDays < currentEvaluation.days) {
    return unavailable('current-incomplete', current, previous);
  }
  if (previousEvaluation.collectedDays < previousEvaluation.days) {
    return unavailable('previous-incomplete', current, previous);
  }
  const currentReading = currentEvaluation.reading;
  const previousReading = previousEvaluation.reading;
  if (currentReading.status !== 'ok' || previousReading.status !== 'ok') {
    return unavailable('no-value', current, previous);
  }
  const currentValue = currentReading.value;
  const previousValue = previousReading.value;
  const delta = currentValue - previousValue;
  const comparison: Extract<Comparison, { status: 'ok' }> = {
    status: 'ok',
    current,
    previous,
    currentValue,
    previousValue,
    delta,
  };
  return previousValue === 0
    ? comparison
    : { ...comparison, ratio: delta / previousValue };
}

export function templateRows(
  period: Period,
  data: EvaluationData,
): TemplateRow[] {
  const readDays = new Set(daysOf(period).filter(day => data.covered.has(day)));
  const periodRuns = data.runs.filter(run => readDays.has(run.day));
  const rows: TemplateRow[] = [];
  for (const [templateRef, runs] of groupBy(
    periodRuns,
    run => run.templateRef,
  )) {
    const values = readBuiltins(period, withRuns(data, runs));
    const runCount = values['template-runs'];
    if (runCount.status !== 'ok' || runCount.value <= 0) {
      continue;
    }
    const newestFirst = [...runs].sort(
      (a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt),
    );
    const estimated = newestFirst.find(run => run.estimateHours !== undefined);
    rows.push({
      templateRef,
      title: newestFirst.find(run => run.templateTitle !== undefined)
        ?.templateTitle,
      estimateHours: estimated?.estimateHours,
      estimateSource: estimated?.estimateSource,
      values,
    });
  }
  return rows.sort((a, b) => compareCodeUnits(a.templateRef, b.templateRef));
}

/** Code-unit order, so the row order does not depend on the host's locale. */
function compareCodeUnits(a: string, b: string): number {
  if (a === b) {
    return 0;
  }
  return a < b ? -1 : 1;
}

function evaluateBuiltin(
  measure: BuiltinMeasureDefinition,
  days: string[],
  data: EvaluationData,
): Evaluation {
  const readDays = new Set(days.filter(day => data.covered.has(day)));
  if (readDays.size === 0) {
    return { reading: NOT_COLLECTED, collectedDays: 0, days: days.length };
  }
  const runs = data.runs.filter(run => readDays.has(run.day));
  return {
    reading: BUILTINS[measure.id].read(runs),
    collectedDays: readDays.size,
    days: days.length,
  };
}

function evaluateConfigured(
  measure: ConfiguredMeasureDefinition,
  days: string[],
  data: EvaluationData,
): Evaluation {
  if (measure.aggregation === 'distinct') {
    throw new Error(
      `configured measure ${measure.id} cannot aggregate distinct values`,
    );
  }
  if (!data.isConfigured(measure.source)) {
    return {
      reading: SOURCE_NOT_CONFIGURED,
      collectedDays: 0,
      days: days.length,
    };
  }
  const stored = data.readings.get(measure.id);
  const daily = days.map(day => stored?.get(day) ?? NOT_COLLECTED);
  return {
    reading: aggregateReadings(daily, measure.aggregation).reading,
    collectedDays: daily.filter(isRead).length,
    days: days.length,
  };
}

function isRead(reading: MeasureReading): boolean {
  return (
    reading.status === 'ok' ||
    (reading.status === 'no-data' && reading.reason !== 'not-collected')
  );
}

function bucketState(
  evaluation: Evaluation,
  clipped: boolean,
  inProgress: boolean,
): BucketState {
  if (evaluation.collectedDays === 0) {
    return 'not-collected';
  }
  const whole =
    evaluation.collectedDays === evaluation.days && !clipped && !inProgress;
  return whole ? 'complete' : 'partial';
}

function unavailable(
  reason: ComparisonGap,
  current: Period,
  previous: Period,
): Comparison {
  return { status: 'unavailable', reason, current, previous };
}

function readBuiltins(
  period: Period,
  data: EvaluationData,
): Record<BuiltinMeasureId, MeasureReading> {
  return {
    'time-saved': readBuiltin('time-saved', period, data),
    'template-runs': readBuiltin('template-runs', period, data),
    'run-duration': readBuiltin('run-duration', period, data),
    'runs-without-estimate': readBuiltin('runs-without-estimate', period, data),
    'template-users': readBuiltin('template-users', period, data),
  };
}

function readBuiltin(
  id: BuiltinMeasureId,
  period: Period,
  data: EvaluationData,
): MeasureReading {
  return evaluate(BUILTINS[id].definition, period, data).reading;
}

function withRuns(
  data: EvaluationData,
  runs: readonly CollectedRun[],
): EvaluationData {
  return { ...data, runs };
}

function groupBy<T>(
  items: readonly T[],
  key: (item: T) => string,
): Map<string, T[]> {
  const groups = new Map<string, T[]>();
  for (const item of items) {
    const name = key(item);
    const group = groups.get(name);
    if (group) {
      group.push(item);
    } else {
      groups.set(name, [item]);
    }
  }
  return groups;
}
