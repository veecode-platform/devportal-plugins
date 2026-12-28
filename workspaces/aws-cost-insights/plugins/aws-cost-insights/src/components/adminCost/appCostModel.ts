import {
  COST_PER_APP_LINE_KEYS,
  CostPerAppLineKey,
  CostPerAppRow,
  CostPerAppTable,
  amountValue,
  unmeasuredRowLines,
} from '../../api/CostPerAppClient';

const CLUSTER_LINE_KEYS = ['clusterDirect', 'idle'] as const;

// A sum is known only when every part is measured. One unmeasured part makes
// the whole unknown, never a smaller number.
export function sumMeasured(
  values: ReadonlyArray<number | null>,
): number | null {
  let total = 0;
  for (const value of values) {
    if (value === null) return null;
    total += value;
  }
  return total;
}

export function clusterOf(row: CostPerAppRow): number | null {
  return sumMeasured(
    CLUSTER_LINE_KEYS.map(key => amountValue(row.amounts[key])),
  );
}

// The part of Unassigned that no measured line explains: cluster cost the
// in-cluster estimate does not cover, and AWS services that neither an app nor
// the platform claims. The platform is already out of Unassigned's total.
export function unassignedRemainder(table: CostPerAppTable): number | null {
  const { unassigned } = table;
  if (unassigned.total === null) return null;
  const measured = COST_PER_APP_LINE_KEYS.reduce(
    (acc, key) => acc + (amountValue(unassigned.amounts[key]) ?? 0),
    0,
  );
  return unassigned.total - measured;
}

export function shareOf(part: number | null, bill: number): number | null {
  return part === null || bill <= 0 ? null : part / bill;
}

export function assignedTotal(rows: CostPerAppRow[]): number | null {
  return sumMeasured(rows.map(row => row.total));
}

export function databaseAndFilesTotal(rows: CostPerAppRow[]): number | null {
  return sumMeasured(rows.map(row => row.databaseAndFiles));
}

export function clusterTotal(rows: CostPerAppRow[]): number | null {
  return sumMeasured(rows.map(clusterOf));
}

// The lines that known totals leave out, because the month has no measurement
// for them.
export function linesLeftOut(rows: CostPerAppRow[]): CostPerAppLineKey[] {
  const known = rows.filter(row => row.total !== null);
  return COST_PER_APP_LINE_KEYS.filter(key =>
    known.some(row => unmeasuredRowLines(row).includes(key)),
  );
}

export function incompleteRowCount(rows: CostPerAppRow[]): number {
  return rows.filter(row => row.total === null).length;
}

// The total of the rows that are measured. Used for history columns, which
// say so when some rows are missing.
export function measuredAssigned(rows: CostPerAppRow[]): number {
  return rows.reduce((acc, row) => acc + (row.total ?? 0), 0);
}
