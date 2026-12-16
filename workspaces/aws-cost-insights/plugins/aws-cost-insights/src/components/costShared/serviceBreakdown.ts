// One service and its amount, for a day or for a whole chart period.
export interface ServiceAmount {
  name: string;
  amount: number;
}

// Rows shown before the rest are folded into one "other services" line.
export const SERVICE_ROW_LIMIT = 8;

// An amount that prints as $0.00 is left out, so it never takes a row.
export function visibleServices(
  items: ReadonlyArray<ServiceAmount>,
): ServiceAmount[] {
  return items
    .filter(item => Math.abs(item.amount) >= 0.005)
    .sort((a, b) => b.amount - a.amount);
}

export function sumAmounts(items: ReadonlyArray<ServiceAmount>): number {
  return items.reduce((sum, item) => sum + item.amount, 0);
}

export function splitTopServices(
  items: ReadonlyArray<ServiceAmount>,
  limit: number = SERVICE_ROW_LIMIT,
): {
  shown: ServiceAmount[];
  rest: ServiceAmount[];
  restTotal: number;
} {
  const sorted = visibleServices(items);
  const rest = sorted.slice(limit);
  return {
    shown: sorted.slice(0, limit),
    rest,
    restTotal: sumAmounts(rest),
  };
}

// Each service's total over the days of a chart, highest first.
export function serviceTotals(
  days: ReadonlyArray<Record<string, unknown>>,
  names: ReadonlyArray<string>,
): ServiceAmount[] {
  return visibleServices(
    names.map(name => ({
      name,
      amount: days.reduce((sum, day) => sum + Number(day[name] ?? 0), 0),
    })),
  );
}
