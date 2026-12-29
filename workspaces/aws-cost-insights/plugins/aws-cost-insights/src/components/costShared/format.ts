export function formatUsd(value: number, locale: string): string {
  // Half a cent below zero would print as minus zero.
  const cents = Math.round(value * 100) / 100 || 0;
  return new Intl.NumberFormat(locale, {
    style: 'currency',
    currency: 'USD',
  }).format(cents);
}

// A share too small to print is not zero.
export function formatShare(share: number, locale: string): string {
  const format = (value: number) =>
    new Intl.NumberFormat(locale, {
      style: 'percent',
      maximumFractionDigits: 1,
    }).format(value);
  return share > 0 && share < 0.001 ? `<${format(0.001)}` : format(share);
}

// Month keys are YYYY-MM in UTC, as the cost-per-app API uses them.
export function formatMonth(month: string, locale: string): string {
  const label = new Intl.DateTimeFormat(locale, {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(`${month}-01T00:00:00Z`));
  return label.charAt(0).toLocaleUpperCase(locale) + label.slice(1);
}

// The short form fits a one-line caption, such as "Oct" in en-US.
export function formatMonthShort(month: string, locale: string): string {
  return new Intl.DateTimeFormat(locale, {
    month: 'short',
    timeZone: 'UTC',
  }).format(new Date(`${month}-01T00:00:00Z`));
}

/** The month inside a sentence, in the locale's own casing. */
export function monthPhrase(month: string, locale: string): string {
  return new Intl.DateTimeFormat(locale, {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(`${month}-01T00:00:00Z`));
}

/** The day under a chart, such as "Nov 5". */
export function formatDayShort(day: string, locale: string): string {
  return new Intl.DateTimeFormat(locale, {
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  }).format(new Date(`${day}T00:00:00Z`));
}

// Day keys are YYYY-MM-DD. A value that is not a date is shown as it came.
export function formatDay(day: string, locale: string): string {
  const date = new Date(`${day}T00:00:00Z`);
  if (Number.isNaN(date.getTime())) return day;
  return new Intl.DateTimeFormat(locale, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(date);
}

export function previousMonth(month: string): string {
  const [year, monthNumber] = month.split('-').map(Number);
  const date = new Date(Date.UTC(year, monthNumber - 2, 1));
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(
    2,
    '0',
  )}`;
}

export const TABULAR_NUMS = { fontVariantNumeric: 'tabular-nums' } as const;

export type Delta =
  | { kind: 'none' }
  | { kind: 'same' }
  | { kind: 'up' | 'down'; amount: number };

// Small moves read as noise, so a change under 50 cents or under 2% of the
// earlier month counts as the same.
export function describeDelta(
  current: number | null,
  previous: number | null,
): Delta {
  if (current === null || previous === null) return { kind: 'none' };
  const diff = current - previous;
  const relative = previous > 0 ? Math.abs(diff) / previous : Infinity;
  if (Math.abs(diff) < 0.5 || relative < 0.02) return { kind: 'same' };
  return { kind: diff > 0 ? 'up' : 'down', amount: Math.abs(diff) };
}
