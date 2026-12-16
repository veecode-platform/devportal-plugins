export const PERIOD_OPTIONS = [7, 28, 90] as const;

export type PeriodDays = (typeof PERIOD_OPTIONS)[number];

export const DEFAULT_PERIOD_DAYS: PeriodDays = 28;

export function isPeriodDays(value: number): value is PeriodDays {
  return PERIOD_OPTIONS.some(option => option === value);
}
