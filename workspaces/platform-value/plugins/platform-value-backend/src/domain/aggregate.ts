import {
  MeasureReading,
  PeriodAggregation,
} from '@veecode-platform/backstage-plugin-platform-value-common';

const NO_DATA: MeasureReading = {
  status: 'no-data',
  reason: 'no day in the period has data',
};

/**
 * Combines daily readings, in day order, into one reading for the period.
 * Days without data are skipped, never counted as zero.
 */
export function aggregateReadings(
  readings: MeasureReading[],
  aggregation: PeriodAggregation,
): { reading: MeasureReading; daysWithData: number } {
  const values = readings.flatMap(r => (r.status === 'ok' ? [r.value] : []));
  if (values.length === 0) {
    const failure = readings.find(r => r.status === 'error');
    const missing = readings.find(r => r.status === 'no-data');
    return { reading: failure ?? missing ?? NO_DATA, daysWithData: 0 };
  }
  const sum = values.reduce((total, value) => total + value, 0);
  const combined: Record<PeriodAggregation, number> = {
    sum,
    avg: sum / values.length,
    max: Math.max(...values),
    last: values[values.length - 1],
    median: median(values)!,
  };
  return {
    reading: { status: 'ok', value: combined[aggregation] },
    daysWithData: values.length,
  };
}

export function median(values: number[]): number | undefined {
  if (values.length === 0) {
    return undefined;
  }
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1
    ? sorted[middle]
    : (sorted[middle - 1] + sorted[middle]) / 2;
}
