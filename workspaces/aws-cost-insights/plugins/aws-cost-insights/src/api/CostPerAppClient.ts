import { CompoundEntityRef } from '@backstage/catalog-model';
import { DiscoveryApi, FetchApi } from '@backstage/core-plugin-api';
import { errorMessageOf } from './errorMessage';

export const COST_PER_APP_LINE_KEYS = [
  'clusterDirect',
  'idle',
  'database',
  'files',
] as const;

export type CostPerAppLineKey = (typeof COST_PER_APP_LINE_KEYS)[number];

// A line the backend could not measure for the month carries no amount.
// Zero is a measured zero, never a stand-in for a missing value.
export type LineAmount =
  | { status: 'ok'; amount: number }
  | { status: 'unavailable'; amount: null };

export type AppLine = {
  key: CostPerAppLineKey;
  label: string;
  source: string;
  split: string;
} & LineAmount;

// The app's part of the database line. Null when that line is unavailable.
export interface DatabaseDetail {
  server: number;
  idle: number;
  data: number;
  avgActiveSessions: number;
  capacityShare: number;
  sizeBytes: number;
}

// The app's part of the database line, as the owner route answers it. A caller
// without the cost read permission gets no sessions and no capacity share:
// either one would turn the server amount into the server's total.
export type AppDatabaseDetail = Omit<
  DatabaseDetail,
  'avgActiveSessions' | 'capacityShare'
> &
  Partial<Pick<DatabaseDetail, 'avgActiveSessions' | 'capacityShare'>>;

// The shared database server for the month. Null when it is not measured.
export interface DatabaseServer {
  instanceCost: number;
  dataCost: number;
  usedByApps: number;
  usedByOther: number;
  unused: number;
  unusedShare: number;
  vcpus: number;
  idleRule: 'share' | 'platform';
  totalSizeBytes: number;
}

export interface AppCost {
  app: string;
  month: string;
  currency: string;
  /** Absent from backends before the daily store. */
  coverage?: Coverage;
  lines: AppLine[];
  databaseAndFiles: number | null;
  total: number | null;
  database: AppDatabaseDetail | null;
}

export interface CostPerAppRow {
  app: string;
  amounts: Record<CostPerAppLineKey, LineAmount>;
  databaseAndFiles: number | null;
  total: number | null;
  database: DatabaseDetail | null;
}

/** Days of the period each source measured; a missing day is not counted as zero. */
export interface Coverage {
  periodDays: number;
  clusterDays: number;
  databaseDays: number;
  /** Hours of those days with a load sample. Absent from backends before 0.15.0. */
  databaseLoadHours?: number;
  filesDays: number;
}

// The platform is kept apart from the apps. Absent from backends before this line.
export interface CostPerAppPlatform {
  services: LineAmount;
  sharedAws: LineAmount;
  total: number | null;
}

// What the bill charges for the cluster, and who used its capacity. The parts
// of `usage` add up to 1; it is null when no day of the month was measured.
export interface ClusterCost {
  machines: number;
  controlPlane: number;
  usage: {
    apps: number;
    platform: number;
    other: number;
    idle: number;
    platformNamespaces: Array<{ namespace: string; share: number }>;
  } | null;
}

/** A backend setting with no value, and the lines that have no measurement without it. */
export interface MissingSetting {
  setting: string;
  lines: Array<'cluster' | 'database' | 'files'>;
}

export interface CostPerAppTable {
  month: string;
  currency: string;
  /** Absent from backends before the daily store. */
  coverage?: Coverage;
  /** Absent from backends before 0.18.0. */
  missingSettings?: MissingSetting[];
  bill: number;
  rows: CostPerAppRow[];
  platform?: CostPerAppPlatform;
  unassigned: {
    amounts: Record<CostPerAppLineKey, LineAmount>;
    databaseAndFiles: number | null;
    total: number | null;
  };
  /** Absent from backends before 0.17.0. */
  cluster?: ClusterCost;
  databaseServer: DatabaseServer | null;
}

/** The cost of one day by AWS service. The day is YYYY-MM-DD. */
export interface BillDay {
  date: string;
  services: Record<string, number>;
}

/** Days as YYYY-MM-DD, from `from` up to, not including, `to`. */
export interface BillPeriod {
  from: string;
  to: string;
}

export class CostPerAppError extends Error {
  readonly status: number;
  readonly source?: string;

  constructor(status: number, message: string, source?: string) {
    super(message);
    this.name = 'CostPerAppError';
    this.status = status;
    this.source = source;
  }
}

async function getJson<T>(
  discoveryApi: DiscoveryApi,
  fetchApi: FetchApi,
  path: string,
): Promise<T> {
  const baseUrl = await discoveryApi.getBaseUrl('cost-insights-aws');
  const response = await fetchApi.fetch(`${baseUrl}/${path}`);

  if (!response.ok) {
    const body = (await response.json().catch(() => ({}))) as {
      error?: unknown;
      source?: string;
    };
    throw new CostPerAppError(
      response.status,
      errorMessageOf(body.error, response.statusText),
      body.source,
    );
  }

  return (await response.json()) as T;
}

// The owner route. The backend reads the app from the entity, so an owner
// without the cost read permission can see their own app.
export function fetchAppCost(
  discoveryApi: DiscoveryApi,
  fetchApi: FetchApi,
  entityRef: CompoundEntityRef,
  month: string,
): Promise<AppCost> {
  const entity = [entityRef.namespace, entityRef.kind, entityRef.name]
    .map(encodeURIComponent)
    .join('/');
  return getJson<AppCost>(
    discoveryApi,
    fetchApi,
    `v1/cost-per-app/entity/${entity}?month=${encodeURIComponent(month)}`,
  );
}

export function fetchCostPerAppTable(
  discoveryApi: DiscoveryApi,
  fetchApi: FetchApi,
  month: string,
): Promise<CostPerAppTable> {
  return getJson<CostPerAppTable>(
    discoveryApi,
    fetchApi,
    `v1/cost-per-app?month=${encodeURIComponent(month)}`,
  );
}

// The same bill the table splits, by day.
export async function fetchBillDays(
  discoveryApi: DiscoveryApi,
  fetchApi: FetchApi,
  period: BillPeriod,
): Promise<BillDay[]> {
  const { days } = await getJson<{ days: BillDay[] }>(
    discoveryApi,
    fetchApi,
    `v1/cost-per-app/bill?from=${period.from}&to=${period.to}`,
  );
  return days;
}

/** The lines with no measurement for the month, in line order. */
export function unmeasuredRowLines(row: CostPerAppRow): CostPerAppLineKey[] {
  return COST_PER_APP_LINE_KEYS.filter(
    key => amountValue(row.amounts[key]) === null,
  );
}

export function unmeasuredAppLines(cost: AppCost): CostPerAppLineKey[] {
  return cost.lines
    .filter(line => amountValue(line) === null)
    .map(line => line.key);
}

// A total leaves out the lines with no measurement, so two months compare only
// when they leave out the same lines. Otherwise a line that starts to be
// measured would read as a rise in cost.
export function comparableTotal(
  total: number | null,
  unmeasured: ReadonlyArray<CostPerAppLineKey>,
  currentUnmeasured: ReadonlyArray<CostPerAppLineKey>,
): number | null {
  return unmeasured.join() === currentUnmeasured.join() ? total : null;
}

// Months turn in UTC, as the bill's do, whatever the browser's time zone.
function monthsBefore(today: Date, count: number): string {
  return new Date(
    Date.UTC(today.getUTCFullYear(), today.getUTCMonth() - count, 1),
  )
    .toISOString()
    .slice(0, 7);
}

// The month before today's. The current month is still open, so its figures move.
export function lastClosedMonth(today: Date): string {
  return monthsBefore(today, 1);
}

// The current month first, then the previous ones.
export function recentMonths(today: Date, count: number): string[] {
  return Array.from({ length: count }, (_, index) =>
    monthsBefore(today, index),
  );
}

export function isOpenMonth(month: string, today: Date): boolean {
  return month === monthsBefore(today, 0);
}

export function amountValue(amount: LineAmount): number | null {
  return amount.status === 'ok' ? amount.amount : null;
}
