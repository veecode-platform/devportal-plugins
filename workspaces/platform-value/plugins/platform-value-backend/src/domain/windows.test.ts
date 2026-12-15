import { DateTime } from 'luxon';
import { Period } from '@veecode-platform/backstage-plugin-platform-value-common';
import { bucketWindows, comparisonWindows, granularityFor } from './windows';
import { addDays, daysOf, periodEnding } from './time';

const TODAY = '2026-12-15';

describe('granularityFor', () => {
  it('uses days up to 14 days and weeks beyond', () => {
    expect(granularityFor(1)).toBe('day');
    expect(granularityFor(14)).toBe('day');
    expect(granularityFor(15)).toBe('week');
    expect(granularityFor(90)).toBe('week');
  });
});

describe('bucketWindows', () => {
  it('gives one bucket per day for a day granularity', () => {
    expect(
      bucketWindows({ from: '2026-12-13', to: '2026-12-15' }, 'day'),
    ).toEqual([
      { from: '2026-12-13', to: '2026-12-13' },
      { from: '2026-12-14', to: '2026-12-14' },
      { from: '2026-12-15', to: '2026-12-15' },
    ]);
  });

  it('clips the first and last Monday-to-Sunday weeks of a 90-day period ending on a Tuesday', () => {
    const period = periodEnding(TODAY, 90);
    const buckets = bucketWindows(period, 'week');

    expect(period).toEqual({ from: '2026-09-17', to: '2026-12-15' });
    expect(buckets).toHaveLength(14);
    expect(buckets[0]).toEqual({ from: '2026-09-17', to: '2026-09-20' });
    expect(buckets[1]).toEqual({ from: '2026-09-21', to: '2026-09-27' });
    expect(buckets[buckets.length - 1]).toEqual({
      from: '2026-12-14',
      to: '2026-12-15',
    });
  });

  it('covers the period exactly, in order, with no overlap', () => {
    const period = periodEnding(TODAY, 90);
    const buckets = bucketWindows(period, 'week');

    expect(buckets.flatMap(bucket => daysOf(bucket))).toEqual(daysOf(period));
  });

  it('starts every bucket after the first on a Monday and keeps each within a week', () => {
    const buckets = bucketWindows(periodEnding(TODAY, 90), 'week');

    for (const bucket of buckets.slice(1)) {
      expect(DateTime.fromISO(bucket.from).weekday).toBe(1);
    }
    for (const bucket of buckets) {
      expect(daysOf(bucket).length).toBeLessThanOrEqual(7);
    }
  });

  it('keeps a period that is exactly one Monday-to-Sunday week as one bucket', () => {
    const week: Period = { from: '2026-12-07', to: '2026-12-13' };
    expect(bucketWindows(week, 'week')).toEqual([week]);
  });
});

describe('comparisonWindows', () => {
  it('compares a period ending yesterday with the same number of days before it', () => {
    const period = periodEnding('2026-12-14', 28);

    expect(comparisonWindows(period, TODAY)).toEqual({
      current: { from: '2026-11-17', to: '2026-12-14' },
      previous: { from: '2026-10-20', to: '2026-11-16' },
    });
  });

  it('leaves out today from a period that ends today', () => {
    const period = periodEnding(TODAY, 28);

    expect(comparisonWindows(period, TODAY)).toEqual({
      current: { from: '2026-11-18', to: '2026-12-14' },
      previous: { from: '2026-10-22', to: '2026-11-17' },
    });
  });

  it('gives windows of equal length, adjacent, and neither holding today', () => {
    const period = periodEnding(TODAY, 30);
    const windows = comparisonWindows(period, TODAY);

    expect(windows).toBeDefined();
    const { current, previous } = windows!;
    expect(daysOf(previous).length).toBe(daysOf(current).length);
    expect(addDays(previous.to, 1)).toBe(current.from);
    expect(current.to < TODAY).toBe(true);
    expect(previous.to < TODAY).toBe(true);
  });

  it('is undefined when the period is only today', () => {
    expect(comparisonWindows(periodEnding(TODAY, 1), TODAY)).toBeUndefined();
  });

  it('compares a one-day period that ended yesterday with the day before it', () => {
    expect(comparisonWindows(periodEnding('2026-12-14', 1), TODAY)).toEqual({
      current: { from: '2026-12-14', to: '2026-12-14' },
      previous: { from: '2026-12-13', to: '2026-12-13' },
    });
  });
});
