import { DateTime } from 'luxon';
import { Period } from '@veecode-platform/backstage-plugin-platform-value-common';

/** The calendar day, YYYY-MM-DD, on which an instant falls in a time zone. */
export function dayInZone(instant: string | Date, timeZone: string): string {
  const dateTime =
    typeof instant === 'string'
      ? DateTime.fromISO(instant, { zone: 'utc' })
      : DateTime.fromJSDate(instant, { zone: 'utc' });
  return dateTime.setZone(timeZone).toISODate()!;
}

/** The period of `days` calendar days whose last day is `lastDay`. */
export function periodEnding(lastDay: string, days: number): Period {
  const to = DateTime.fromISO(lastDay, { zone: 'utc' });
  return { from: to.minus({ days: days - 1 }).toISODate()!, to: lastDay };
}

export function addDays(day: string, days: number): string {
  return DateTime.fromISO(day, { zone: 'utc' }).plus({ days }).toISODate()!;
}

/** Every day of a period, in order. */
export function daysOf(period: Period): string[] {
  const days: string[] = [];
  let day = DateTime.fromISO(period.from, { zone: 'utc' });
  const last = DateTime.fromISO(period.to, { zone: 'utc' });
  while (day <= last) {
    days.push(day.toISODate()!);
    day = day.plus({ days: 1 });
  }
  return days;
}

/** The last instant of a local day, used as the evaluation time of a daily query. */
export function endOfDay(day: string, timeZone: string): Date {
  return DateTime.fromISO(day, { zone: timeZone }).endOf('day').toJSDate();
}
