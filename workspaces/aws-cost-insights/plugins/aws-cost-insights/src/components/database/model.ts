// A value the response did not give: null, or a field a backend without it
// never sends at all. Both count as unmeasured.
export function isMissing<T>(
  value: T | null | undefined,
): value is null | undefined {
  return value === null || value === undefined;
}

// The admin reads the idle sentence only when the server was idle for more
// than this share of the month.
export const MOSTLY_IDLE_SHARE = 0.7;

export function isMostlyIdle(unusedShare: number): boolean {
  return unusedShare > MOSTLY_IDLE_SHARE;
}

// Widths in percent for a bar whose segments are the given amounts. The bar is
// the sum of its segments, so it always fills 100%. A negative amount draws
// nothing, and a bar whose amounts add up to zero draws no segment at all.
export function barWidths(amounts: number[]): number[] {
  const parts = amounts.map(amount => Math.max(0, amount));
  const sum = parts.reduce((acc, part) => acc + part, 0);
  if (sum === 0) return parts.map(() => 0);

  const widths = parts.map(part => (part / sum) * 100);
  // The last drawn segment takes the remainder, so rounding cannot leave a gap.
  const last = widths.length - 1;
  if (last >= 0 && parts[last] > 0) {
    widths[last] = 100 - widths.slice(0, last).reduce((acc, w) => acc + w, 0);
  }
  return widths;
}
