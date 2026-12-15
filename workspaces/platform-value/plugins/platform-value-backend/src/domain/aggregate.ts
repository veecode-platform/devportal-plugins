import {
  MeasureReading,
  PeriodAggregation,
} from '@veecode-platform/backstage-plugin-platform-value-common';

export type CombinableAggregation = Exclude<PeriodAggregation, 'distinct'>;

export const NOT_COLLECTED: MeasureReading = {
  status: 'no-data',
  reason: 'not-collected',
};

/**
 * Combines daily readings, in day order, into one reading for the period.
 * Days without data are skipped, never counted as zero.
 */
export function aggregateReadings(
  readings: readonly MeasureReading[],
  aggregation: CombinableAggregation,
): { reading: MeasureReading } {
  const values = readings.flatMap(r => (r.status === 'ok' ? [r.value] : []));
  if (values.length === 0) {
    const failure = readings.find(r => r.status === 'error');
    const missing = readings.find(r => r.status === 'no-data');
    return { reading: failure ?? missing ?? NOT_COLLECTED };
  }
  const sum = values.reduce((total, value) => total + value, 0);
  const combined: Record<CombinableAggregation, number> = {
    sum,
    avg: sum / values.length,
    max: Math.max(...values),
    last: values[values.length - 1],
    median: median(values)!,
  };
  return { reading: { status: 'ok', value: combined[aggregation] } };
}

export function median(values: readonly number[]): number | undefined {
  if (values.length === 0) {
    return undefined;
  }
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1
    ? sorted[middle]
    : (sorted[middle - 1] + sorted[middle]) / 2;
}
