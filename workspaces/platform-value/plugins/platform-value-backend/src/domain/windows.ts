import { DateTime } from 'luxon';
import { Period } from '@veecode-platform/backstage-plugin-platform-value-common';
import { addDays, daysOf } from './time';

export type Granularity = 'day' | 'week';

export function granularityFor(days: number): Granularity {
  return days <= 14 ? 'day' : 'week';
}

/**
 * The trend buckets of a period, in order, covering it exactly. A week runs
 * Monday to Sunday and is clipped to the period at both edges.
 */
export function bucketWindows(
  period: Period,
  granularity: Granularity,
): Period[] {
  if (granularity === 'day') {
    return daysOf(period).map(day => ({ from: day, to: day }));
  }
  const weeks: Period[] = [];
  let from = period.from;
  while (from <= period.to) {
    const weekEnd = DateTime.fromISO(from, { zone: 'utc' })
      .endOf('week')
      .toISODate()!;
    const to = weekEnd < period.to ? weekEnd : period.to;
    weeks.push({ from, to });
    from = addDays(to, 1);
  }
  return weeks;
}

export function comparisonWindows(
  period: Period,
  today: string,
): { current: Period; previous: Period } | undefined {
  const lastClosedDay = addDays(today, -1);
  const current: Period = {
    from: period.from,
    to: period.to < lastClosedDay ? period.to : lastClosedDay,
  };
  const length = daysOf(current).length;
  if (length === 0) {
    return undefined;
  }
  return {
    current,
    previous: {
      from: addDays(period.from, -length),
      to: addDays(period.from, -1),
    },
  };
}
