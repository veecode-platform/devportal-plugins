import {
  COST_PER_APP_LINE_KEYS,
  CostPerAppLineKey,
  CostPerAppPlatform,
  CostPerAppRow,
  CostPerAppTable,
  LineAmount,
} from '../../api/CostPerAppClient';

export type Lines = Record<CostPerAppLineKey, number | null>;

export const ok = (amount: number): LineAmount => ({ status: 'ok', amount });
export const unavailable: LineAmount = { status: 'unavailable', amount: null };

function amountsOf(lines: Lines): CostPerAppRow['amounts'] {
  const amounts = {} as CostPerAppRow['amounts'];
  for (const key of COST_PER_APP_LINE_KEYS) {
    const value = lines[key];
    amounts[key] = value === null ? unavailable : ok(value);
  }
  return amounts;
}

// A row's total and database-plus-files are known only when their parts are.
export function app(name: string, values: Partial<Lines>): CostPerAppRow {
  const lines = { clusterDirect: 0, idle: 0, database: 0, files: 0, ...values };
  const parts = COST_PER_APP_LINE_KEYS.map(key => lines[key]);
  return {
    app: name,
    amounts: amountsOf(lines),
    databaseAndFiles:
      lines.database === null || lines.files === null
        ? null
        : lines.database + lines.files,
    total: parts.includes(null)
      ? null
      : parts.reduce<number>((acc, value) => acc + (value ?? 0), 0),
    database: null,
  };
}

// The platform's cluster services and shared AWS for the month, kept apart from
// the apps: 5 + 2.
export const PLATFORM: CostPerAppPlatform = {
  services: ok(5),
  sharedAws: ok(2),
  total: 7,
};

// The unassigned cluster lines are unmeasured by default, as in the backend.
export function table(
  month: string,
  bill: number,
  rows: CostPerAppRow[],
  unassignedTotal: number | null,
  overrides: Partial<CostPerAppTable> & {
    unassignedLines?: Partial<Lines>;
  } = {},
): CostPerAppTable {
  const { unassignedLines, ...rest } = overrides;
  const lines: Lines = {
    clusterDirect: null,
    idle: null,
    database: 0,
    files: 0,
    ...unassignedLines,
  };
  return {
    month,
    currency: 'USD',
    bill,
    rows,
    platform: PLATFORM,
    unassigned: {
      amounts: amountsOf(lines),
      databaseAndFiles: (lines.database ?? 0) + (lines.files ?? 0),
      total: unassignedTotal,
    },
    databaseServer: null,
    ...rest,
  };
}
