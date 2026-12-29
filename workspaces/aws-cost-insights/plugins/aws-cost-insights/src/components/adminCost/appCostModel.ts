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

/** The figures of a row of the table, in column order. */
export const APP_COLUMNS = ['cluster', 'database', 'files', 'total'] as const;
export type AppColumn = (typeof APP_COLUMNS)[number];

export function columnValue(
  row: CostPerAppRow,
  column: AppColumn,
): number | null {
  switch (column) {
    case 'cluster':
      return clusterOf(row);
    case 'total':
      return row.total;
    default:
      return amountValue(row.amounts[column]);
  }
}

// Highest first. Rows with no figure go last, and ties fall back to the name.
export function sortRows(
  rows: ReadonlyArray<CostPerAppRow>,
  column: AppColumn,
): CostPerAppRow[] {
  return [...rows].sort((a, b) => {
    const left = columnValue(a, column);
    const right = columnValue(b, column);
    if (left === null || right === null) {
      if (left === right) return a.app.localeCompare(b.app);
      return left === null ? 1 : -1;
    }
    return right - left || a.app.localeCompare(b.app);
  });
}

const TOP_ROWS = 8;

/** The first rows, and the rest that one line can stand for. One row left over is shown as itself. */
export function topRows(sorted: ReadonlyArray<CostPerAppRow>): {
  top: CostPerAppRow[];
  rest: CostPerAppRow[];
} {
  return sorted.length <= TOP_ROWS + 1
    ? { top: [...sorted], rest: [] }
    : { top: sorted.slice(0, TOP_ROWS), rest: sorted.slice(TOP_ROWS) };
}

export function columnTotal(
  rows: ReadonlyArray<CostPerAppRow>,
  column: AppColumn,
): number | null {
  return sumMeasured(rows.map(row => columnValue(row, column)));
}

/** The bill in the four parts the overview draws. They add up to it. */
export interface BillSplit {
  apps: number | null;
  platform: number | null;
  idleDatabase: number | null;
  other: number | null;
}

export function billSplit(table: CostPerAppTable): BillSplit {
  const server = table.databaseServer;
  // Under the share rule the apps already carry the idle capacity.
  const idleDatabase = server?.idleRule === 'platform' ? server.unused : null;
  const unassigned = table.unassigned.total;
  return {
    apps: columnTotal(table.rows, 'total'),
    platform: table.platform?.total ?? null,
    idleDatabase,
    other: unassigned === null ? null : unassigned - (idleDatabase ?? 0),
  };
}

export function shareOf(part: number | null, bill: number): number | null {
  return part === null || bill <= 0 ? null : part / bill;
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
