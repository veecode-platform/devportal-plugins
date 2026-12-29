import { BillPeriod, isOpenMonth } from '../../api/CostPerAppClient';

export const PRESET_DAYS = [30, 60, 90, 180] as const;

export type PeriodChoice =
  | { kind: 'month'; month: string }
  | { kind: 'days'; days: (typeof PRESET_DAYS)[number] }
  | { kind: 'custom'; first: string; last: string };

const DAY_MS = 86_400_000;

/** The backend refuses a longer period. */
export const MAX_PERIOD_DAYS = 366;

function addDays(day: string, count: number): string {
  return new Date(Date.parse(`${day}T00:00:00Z`) + count * DAY_MS)
    .toISOString()
    .slice(0, 10);
}

export function dayOf(date: Date): string {
  return date.toISOString().slice(0, 10);
}

export function daysIn({ from, to }: BillPeriod): number {
  return (Date.parse(to) - Date.parse(from)) / DAY_MS;
}

/** The whole month, so an open one is the same request on every day of it. */
export function monthPeriod(month: string): BillPeriod {
  const from = `${month}-01`;
  return { from, to: `${addDays(from, 31).slice(0, 7)}-01` };
}

/** A preset ends yesterday; a custom period includes both of its days. */
export function periodOf(choice: PeriodChoice, today: Date): BillPeriod {
  switch (choice.kind) {
    case 'month':
      return monthPeriod(choice.month);
    case 'days': {
      const to = dayOf(today);
      return { from: addDays(to, -choice.days), to };
    }
    default:
      return { from: choice.first, to: addDays(choice.last, 1) };
  }
}

/**
 * The period in the form the entity, account and organization routes take:
 * the days before an end that is not included. An open month ends today, as
 * those routes ask Cost Explorer for the period as it is given.
 */
export function intervalsOf(choice: PeriodChoice, today: Date): string {
  const period = periodOf(choice, today);
  const to =
    choice.kind === 'month' && isOpenMonth(choice.month, today)
      ? addDays(dayOf(today), 1)
      : period.to;
  return `R${daysIn({ from: period.from, to })}/P1D/${to}`;
}
