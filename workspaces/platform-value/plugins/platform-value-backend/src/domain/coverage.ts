import { Period } from '@veecode-platform/backstage-plugin-platform-value-common';
import { dayInZone, daysOf } from './time';

/**
 * Days that one successful collection read. `from` is the first day read, as
 * YYYY-MM-DD in the configured time zone; `through` is the instant the
 * collection ran, as an ISO 8601 string.
 */
export interface CoverageInterval {
  from: string;
  through: string;
}

/**
 * Adds the interval of a successful collection to the stored intervals of its
 * source. The new interval merges with every stored interval it overlaps or
 * touches, so the result is the fewest intervals that describe the same days.
 *
 * A stored interval that holds no whole day is dropped: it covers no day, and only
 * the newest interval counts for today.
 */
export function addCoverage(
  stored: readonly CoverageInterval[],
  collected: CoverageInterval,
  timeZone: string,
): CoverageInterval[] {
  let from = collected.from;
  const kept: CoverageInterval[] = [];
  for (const interval of stored) {
    const throughDay = dayInZone(interval.through, timeZone);
    if (collected.from <= throughDay) {
      from = interval.from < from ? interval.from : from;
    } else if (interval.from < throughDay) {
      kept.push(interval);
    }
  }
  return [...kept, { from, through: collected.through }];
}

/** The interval that holds the latest successful collection. */
export function latestInterval(
  intervals: readonly CoverageInterval[],
): CoverageInterval | undefined {
  let latest: CoverageInterval | undefined;
  for (const interval of intervals) {
    if (
      latest === undefined ||
      Date.parse(interval.through) > Date.parse(latest.through)
    ) {
      latest = interval;
    }
  }
  return latest;
}

/**
 * The days of the period that the intervals cover.
 *
 * A past day is covered when an interval starts on or before it and a
 * collection ran after the day ended. Today is covered as a running count when
 * the latest collection ran today and its interval starts on or before today.
 */
export function daysCoveredBy(
  intervals: readonly CoverageInterval[],
  period: Period,
  now: Date,
  timeZone: string,
): string[] {
  const today = dayInZone(now, timeZone);
  const latest = latestInterval(intervals);
  const runningToday =
    latest !== undefined &&
    latest.from <= today &&
    dayInZone(latest.through, timeZone) === today;

  return daysOf(period).filter(day => {
    if (day === today) {
      return runningToday;
    }
    return intervals.some(
      interval =>
        interval.from <= day && day < dayInZone(interval.through, timeZone),
    );
  });
}
