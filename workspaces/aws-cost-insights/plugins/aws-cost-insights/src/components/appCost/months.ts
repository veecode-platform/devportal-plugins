import { previousMonth } from '../costShared/format';

// Month keys are YYYY-MM in UTC. Names keep the locale's own casing inside a
// sentence: "November 2026" in English, "novembro de 2026" in Portuguese.
function monthDate(month: string): Date {
  return new Date(`${month}-01T00:00:00Z`);
}

export function monthPhrase(month: string, locale: string): string {
  return new Intl.DateTimeFormat(locale, {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(monthDate(month));
}

export function monthAxisLabel(month: string, locale: string): string {
  return new Intl.DateTimeFormat(locale, {
    month: 'short',
    year: '2-digit',
    timeZone: 'UTC',
  }).format(monthDate(month));
}

// The closed months that end at lastClosed, oldest first.
export function closedMonthsEndingAt(
  lastClosed: string,
  count: number,
): string[] {
  const months: string[] = [];
  let current = lastClosed;
  for (let index = 0; index < count; index += 1) {
    months.unshift(current);
    current = previousMonth(current);
  }
  return months;
}

// A month from the link is used only when this page offers it. Anything else
// falls back to the default and reports the requested text, so it can be shown.
export function monthFromLink(
  requested: string | null,
  offered: string[],
  fallback: string,
): { month: string; notOffered: string | null } {
  if (!requested) return { month: fallback, notOffered: null };
  if (offered.includes(requested))
    return { month: requested, notOffered: null };
  return { month: fallback, notOffered: requested };
}
