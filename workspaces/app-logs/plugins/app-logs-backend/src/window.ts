import { InputError } from '@backstage/errors';
import { DateTime } from 'luxon';
import { type AppLogsSettings, type Schedule, WEEKDAYS } from './config';

const DEFAULT_WINDOW_MS = 24 * 3600_000;
const MIN_WINDOW_MS = 60_000;
/** Loki refuses a longer period unless it is configured for it. */
const MAX_WINDOW_DAYS = 30;
const UNITS = { m: 60_000, h: 3600_000, d: 86_400_000 } as const;
const TIME_EXAMPLE = '2026-01-31T15:00';

export interface Window {
  from: number;
  to: number;
  /** The caller asked for more than the logs that are kept. */
  cut: boolean;
}

/** Turns `since` and `until` into a period, inside what Loki keeps. */
export function windowOf(
  input: { since?: string; until?: string },
  settings: Pick<AppLogsSettings, 'retentionHours' | 'timeZone'>,
  now: number,
): Window {
  const { retentionHours } = settings;
  const oldest =
    retentionHours === undefined ? -Infinity : now - retentionHours * UNITS.h;
  const to = input.until
    ? Math.min(instant(input.until, settings.timeZone, 'until'), now)
    : now;
  const duration = input.since?.trim().match(/^(\d{1,4})([mhd])$/);
  let from: number;
  if (duration) {
    from = to - Number(duration[1]) * UNITS[duration[2] as keyof typeof UNITS];
  } else if (input.since) {
    from = instant(input.since, settings.timeZone, 'since');
  } else {
    from = to - DEFAULT_WINDOW_MS;
  }
  if (to <= oldest) {
    throw new InputError(
      `Logs are kept for ${retentionHours} hours, and this period is older. Say so to the person: nobody can read them any more.`,
    );
  }
  if (from >= to) {
    throw new InputError('since must be before until, and not in the future');
  }
  const start = Math.min(Math.max(from, oldest), to - MIN_WINDOW_MS);
  if (to - start > MAX_WINDOW_DAYS * UNITS.d) {
    throw new InputError(
      `Ask for at most ${MAX_WINDOW_DAYS} days at a time, with since and until`,
    );
  }
  return {
    from: start,
    to,
    cut: from < oldest,
  };
}

function instant(text: string, zone: string, field: string): number {
  const time = DateTime.fromISO(text.trim(), { zone });
  if (!time.isValid) {
    throw new InputError(
      `${field} must be ${
        field === 'since' ? 'a duration such as 30m, 6h or 7d, or ' : ''
      }a date and time such as ${TIME_EXAMPLE} (without an offset, it is read in ${zone})`,
    );
  }
  return time.toMillis();
}

/** A time for a person to read, to the second. */
export function localTime(time: number, zone: string): string {
  return DateTime.fromMillis(time, { zone }).toFormat(
    "yyyy-MM-dd'T'HH:mm:ssZZ",
  );
}

/** A time to pass back in the next call. */
export function exactTime(time: number, zone: string): string {
  return DateTime.fromMillis(time, { zone }).toFormat(
    "yyyy-MM-dd'T'HH:mm:ss.SSSZZ",
  );
}

export interface Period {
  from: number;
  to: number;
}

/** The parts of a period in which the schedule keeps the app off. */
export function offPeriods(
  schedule: Schedule | undefined,
  zone: string,
  period: Period,
): Period[] {
  if (!schedule) {
    return [];
  }
  const off: Period[] = [];
  let cursor = period.from;
  let day = DateTime.fromMillis(period.from, { zone }).startOf('day');
  while (day.toMillis() < period.to) {
    if (schedule.days.includes(WEEKDAYS[day.weekday - 1])) {
      const on = atClock(day, schedule.from);
      const end = atClock(day, schedule.to);
      if (on > cursor) {
        off.push({ from: cursor, to: Math.min(on, period.to) });
      }
      cursor = Math.max(cursor, end);
    }
    day = day.plus({ days: 1 });
  }
  if (cursor < period.to) {
    off.push({ from: cursor, to: period.to });
  }
  return off.filter(part => part.to > part.from);
}

function atClock(day: DateTime, clock: string): number {
  const [hour, minute] = clock.split(':').map(Number);
  return day.set({ hour, minute }).toMillis();
}

const DAY_NAMES: Record<(typeof WEEKDAYS)[number], string> = {
  mon: 'Monday',
  tue: 'Tuesday',
  wed: 'Wednesday',
  thu: 'Thursday',
  fri: 'Friday',
  sat: 'Saturday',
  sun: 'Sunday',
};

export function scheduleSentence(schedule: Schedule): string {
  const days = WEEKDAYS.filter(day => schedule.days.includes(day)).map(
    day => DAY_NAMES[day],
  );
  return `the app is on from ${schedule.from} to ${schedule.to} on ${days.join(
    ', ',
  )}`;
}
