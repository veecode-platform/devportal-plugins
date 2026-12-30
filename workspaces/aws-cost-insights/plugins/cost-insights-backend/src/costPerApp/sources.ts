/**
 * Copyright Amazon.com, Inc. or its affiliates. All Rights Reserved.
 * Licensed under the Apache License, Version 2.0 (the "License").
 * You may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *     http://www.apache.org/licenses/LICENSE-2.0
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

import {
  CostExplorerClient,
  Dimension,
  GetCostAndUsageCommand,
  GetCostAndUsageCommandOutput,
  Granularity,
  GroupDefinitionType,
} from '@aws-sdk/client-cost-explorer';
import { CacheService } from '@backstage/backend-plugin-api';
import { CostInsightsAwsConfigCostPerApp } from '../config/types';
import { fromMicros, Micros, sumMicros, toMicros } from './allocate';
import { clusterPriceFactor, clusterUsage } from './clusterUsage';
import { buildCostPerApp, CostInputs } from './costPerApp';
import { DatabaseServerSplit, splitDatabaseServer } from './databaseServer';
import {
  BillDay,
  BillPeriod,
  CostPerAppSource,
  CostSourceError,
  CostSourceName,
} from './router';
import {
  combineDays,
  daysBetween,
  DayUsage,
  HOURS_PER_DAY,
  isMeasured,
  namespaceTotals,
  PeriodUsage,
  utcDay,
} from './usageDays';
import { UsageStore } from './usageStore';

const RDS_SERVICE = 'Amazon Relational Database Service';
const EFS_SERVICE = 'Amazon Elastic File System';
const EC2_INSTANCES_SERVICE = 'Amazon Elastic Compute Cloud - Compute';
/** Cost Explorer has named EKS both ways. */
const EKS_SERVICES = [
  'Amazon Elastic Container Service for Kubernetes',
  'Amazon Elastic Kubernetes Service',
];
const RESERVED_NAMESPACE_PREFIX = 'apps';
/** The app part of a database name: 3 to 34 characters. */
const APP_NAME = '[a-z][a-z0-9-]{1,32}[a-z0-9]';

export type JsonGetter = (
  url: string,
  source: CostSourceName,
) => Promise<unknown>;

export type CostPerAppDeps = {
  config: CostInsightsAwsConfigCostPerApp;
  costMetric: string;
  costExplorer: Pick<CostExplorerClient, 'send'>;
  /**
   * Keeps each month's bill, since every Cost Explorer request is charged. The
   * report itself is not cached: the stored days change every hour.
   */
  billCache?: {
    cache: Pick<CacheService, 'get' | 'set'>;
    ttlMs: number;
    /** A cache read slower than this counts as a miss. */
    readTimeoutMs: number;
    /** The account whose credentials read the bill; another account's bill is kept apart. */
    account: string;
  };
  /** Epoch milliseconds for "now"; a month still in progress is measured up to this hour. */
  now?: () => number;
};

/** A source that does not answer in this time fails the day; the next run asks again. */
const SOURCE_TIMEOUT_MS = 2 * 60 * 1000;

export async function getJson(
  url: string,
  source: CostSourceName,
): Promise<unknown> {
  let response: Response;
  try {
    response = await fetch(url, {
      signal: AbortSignal.timeout(SOURCE_TIMEOUT_MS),
    });
  } catch {
    throw new CostSourceError(source, `${source} is unreachable`);
  }
  if (!response.ok) {
    throw new CostSourceError(source, `${source} answered ${response.status}`);
  }
  try {
    return await response.json();
  } catch {
    throw new CostSourceError(source, `${source} returned an invalid body`);
  }
}

export function requireUrl(
  value: string | undefined,
  source: CostSourceName,
): string {
  if (!value) {
    throw new CostSourceError(source, `${source} has no address configured`);
  }
  return value.replace(/\/$/, '');
}

export type MonthWindow = {
  start: string;
  end: string;
  days: number;
  startEpochSeconds: number;
  endEpochSeconds: number;
};

function isoDay(date: Date): string {
  return date.toISOString().slice(0, 10);
}

/** One UTC day, from its midnight up to, not including, the next one. */
export function dayWindow(day: string): MonthWindow {
  const start = Date.parse(`${day}T00:00:00Z`);
  return {
    start: day,
    end: isoDay(new Date(start + 86_400_000)),
    days: 1,
    startEpochSeconds: start / 1000,
    endEpochSeconds: start / 1000 + 86_400,
  };
}

/** A calendar month, from its first day up to, not including, the next month. */
export function monthWindow(month: string): MonthWindow {
  const [yearText, monthText] = month.split('-');
  const monthIndex = Number(monthText) - 1;
  const start = new Date(Date.UTC(Number(yearText), monthIndex, 1));
  const end = new Date(Date.UTC(Number(yearText), monthIndex + 1, 1));
  return {
    start: isoDay(start),
    end: isoDay(end),
    days: (end.getTime() - start.getTime()) / 86_400_000,
    startEpochSeconds: start.getTime() / 1000,
    endEpochSeconds: end.getTime() / 1000,
  };
}

/**
 * The regex of the names a template writes. The config reader accepts no
 * special character in a template or an environment, so both go in as they are.
 */
function namePattern(
  template: string,
  environments: readonly string[],
  app: string,
): string {
  return `^${template
    .replace('{app}', app)
    .replace('{environment}', `(${environments.join('|')})`)}$`;
}

/** The app is what a database name has in the place of {app}. */
export function appFromDatabase(
  datname: string,
  environments: readonly string[],
  template: string,
): string | undefined {
  return new RegExp(
    namePattern(template, environments, `(?<app>${APP_NAME})`),
  ).exec(datname)?.groups?.app;
}

/** The app is what a namespace has in the place of {app}; the shared apps namespace names no app. */
export function appFromNamespace(
  namespace: string,
  environments: readonly string[],
  template: string,
): string | undefined {
  const app = new RegExp(
    namePattern(template, environments, '(?<app>.+)'),
  ).exec(namespace)?.groups?.app;
  return app && app !== RESERVED_NAMESPACE_PREFIX ? app : undefined;
}

/**
 * Bytes used per namespace on the apps' volumes, added up hourly over the
 * month, so a folder held for a day weighs a day. A volume mounted on two
 * nodes has one kubelet series per node, and kube-state-metrics may run twice,
 * so both sides are reduced to one series per claim before the join. The
 * namespace then takes the largest claim, not the sum: the storage class
 * gives every claim of a namespace the same folder (/apps/<namespace>,
 * ensureUniqueDirectory=false), so each claim reports the whole folder, and
 * adding them would count it once per claim.
 */
export function volumeBytesQuery(storageClass: string, range: string): string {
  const perClaim = 'namespace, persistentvolumeclaim';
  const used = `max by (${perClaim}) (kubelet_volume_stats_used_bytes)`;
  const ofClass = `max by (${perClaim}) (kube_persistentvolumeclaim_info{storageclass="${storageClass}"})`;
  return `sum_over_time((max by (namespace) (${used} * on (${perClaim}) group_left() ${ofClass}))[${range}:1h])`;
}

/**
 * Bytes per database series added up hourly like the volumes. Each hour
 * averages its own samples, so a scrape interval longer than the lookback
 * still counts, and a database on two servers keeps both.
 */
export function databaseSizeQuery(
  environments: readonly string[],
  template: string,
  serverSelector: string,
  range: string,
): string {
  const matchers = [
    `datname=~"${namePattern(template, environments, APP_NAME)}"`,
    serverSelector,
  ]
    .filter(matcher => matcher !== '')
    .join(', ');
  return `sum_over_time(avg_over_time(pg_database_size_bytes{${matchers}}[1h])[${range}:1h])`;
}

type OpenCostBody = {
  data?: Array<Record<string, { totalCost?: number } | undefined>>;
};

/** Cost per label value, or per namespace, for the month. Keys starting with __ are OpenCost's own buckets. */
export async function openCostTotals(
  getter: JsonGetter,
  baseUrl: string,
  window: MonthWindow,
  aggregate: string,
  shareIdle: boolean,
): Promise<Record<string, number>> {
  const query = new URLSearchParams({
    window: `${window.start}T00:00:00Z,${window.end}T00:00:00Z`,
    aggregate,
    accumulate: 'true',
    shareIdle: String(shareIdle),
  });
  if (shareIdle) {
    // OpenCost shares idle cost only when idle is part of the allocation.
    query.set('includeIdle', 'true');
  }
  const body = (await getter(
    `${baseUrl}/allocation/compute?${query.toString()}`,
    'opencost',
  )) as OpenCostBody;
  const allocations = body?.data?.[0];
  if (!allocations || typeof allocations !== 'object') {
    throw new CostSourceError(
      'opencost',
      'OpenCost has no allocations in the period',
    );
  }
  return Object.fromEntries(
    Object.entries(allocations).map(([key, value]) => [
      key,
      value?.totalCost ?? 0,
    ]),
  );
}

export type ThanosSample = { labels: Record<string, string>; value: number };

export type ThanosSeries = {
  labels: Record<string, string>;
  /** Timestamp in epoch seconds, and the value at that timestamp. */
  points: Array<[number, number]>;
};

type ThanosBody = {
  status?: string;
  data?: {
    result?: Array<{
      metric: Record<string, string>;
      value: [number, string];
      values?: Array<[number, string]>;
    }>;
  };
};

async function thanosQuery(
  getter: JsonGetter,
  baseUrl: string,
  path: 'query' | 'query_range',
  params: Record<string, string>,
) {
  const body = (await getter(
    // A partial answer would be stored as the whole day, so a missing store fails instead.
    `${baseUrl}/api/v1/${path}?${new URLSearchParams({
      ...params,
      partial_response: 'false',
    }).toString()}`,
    'thanos',
  )) as ThanosBody;
  const result = body?.data?.result;
  if (body?.status !== 'success' || !result) {
    throw new CostSourceError('thanos', 'Thanos returned no query result');
  }
  return result;
}

export async function thanosInstant(
  getter: JsonGetter,
  baseUrl: string,
  query: string,
  endEpochSeconds: number,
): Promise<ThanosSample[]> {
  const result = await thanosQuery(getter, baseUrl, 'query', {
    query,
    time: String(endEpochSeconds),
  });
  return result.map(sample => ({
    labels: sample.metric,
    value: Number(sample.value[1]),
  }));
}

/** One series per label set, with a point at each step from start to end, both in epoch seconds. */
export async function thanosRange(
  getter: JsonGetter,
  baseUrl: string,
  query: string,
  startEpochSeconds: number,
  endEpochSeconds: number,
  stepSeconds: number,
): Promise<ThanosSeries[]> {
  const result = await thanosQuery(getter, baseUrl, 'query_range', {
    query,
    start: String(startEpochSeconds),
    end: String(endEpochSeconds),
    step: String(stepSeconds),
  });
  return result.map(series => ({
    labels: series.metric,
    points: (series.values ?? []).map(
      ([timestamp, value]): [number, number] => [
        Number(timestamp),
        Number(value),
      ],
    ),
  }));
}

type BillLine = { service: string; usageType: string; amount: Micros };

type BillQuery = {
  costExplorer: Pick<CostExplorerClient, 'send'>;
  period: BillPeriod;
  costMetric: string;
  linkedAccountId: string | undefined;
};

/** Every page of the account's bill for the period, as the groups of each date. */
async function readBill(
  { costExplorer, period, costMetric, linkedAccountId }: BillQuery,
  granularity: Granularity,
  dimensions: readonly Dimension[],
): Promise<Array<{ date: string; keys: string[]; amount: Micros }>> {
  const groups: Array<{ date: string; keys: string[]; amount: Micros }> = [];
  let nextPageToken: string | undefined;
  do {
    let response: GetCostAndUsageCommandOutput;
    try {
      response = await costExplorer.send(
        new GetCostAndUsageCommand({
          NextPageToken: nextPageToken,
          TimePeriod: { Start: period.from, End: period.to },
          Granularity: granularity,
          Metrics: [costMetric],
          GroupBy: dimensions.map(Key => ({
            Type: GroupDefinitionType.DIMENSION,
            Key,
          })),
          Filter: linkedAccountId
            ? {
                Dimensions: {
                  Key: Dimension.LINKED_ACCOUNT,
                  Values: [linkedAccountId],
                },
              }
            : undefined,
        }),
      );
    } catch {
      throw new CostSourceError('aws-bill', 'Cost Explorer unavailable');
    }
    for (const result of response.ResultsByTime ?? []) {
      for (const group of result.Groups ?? []) {
        groups.push({
          date: result.TimePeriod?.Start ?? '',
          keys: group.Keys ?? [],
          amount: toMicros(Number(group.Metrics?.[costMetric]?.Amount ?? 0)),
        });
      }
    }
    nextPageToken = response.NextPageToken;
  } while (nextPageToken);
  return groups;
}

/** The month's bill for the account, by service and usage type. */
async function billLines(query: BillQuery): Promise<BillLine[]> {
  const groups = await readBill(query, Granularity.MONTHLY, [
    Dimension.SERVICE,
    Dimension.USAGE_TYPE,
  ]);
  return groups.map(({ keys: [service = '', usageType = ''], amount }) => ({
    service,
    usageType,
    amount,
  }));
}

/** The same bill by day and service, in day order. A day with no charge is left out. */
async function billDays(query: BillQuery): Promise<BillDay[]> {
  const groups = await readBill(query, Granularity.DAILY, [Dimension.SERVICE]);
  const days = new Map<string, BillDay>();
  for (const {
    date,
    keys: [service = ''],
    amount,
  } of groups) {
    const day = days.get(date) ?? { date, services: [] };
    day.services.push({ service, amount });
    days.set(date, day);
  }
  return [...days.values()].sort((a, b) => a.date.localeCompare(b.date));
}

function sumLines(
  lines: BillLine[],
  keep: (line: BillLine) => boolean,
): Micros {
  return sumMicros(lines.filter(keep).map(line => line.amount));
}

function sumByApp(
  byKey: Readonly<Record<string, number>>,
  appOf: (key: string) => string | undefined,
): Record<string, number> {
  const totals: Record<string, number> = Object.create(null);
  for (const [key, value] of Object.entries(byKey)) {
    const app = appOf(key);
    if (app) {
      totals[app] = (totals[app] ?? 0) + value;
    }
  }
  return totals;
}

/**
 * Cost per app from OpenCost's namespace/app keys. OpenCost's own buckets
 * start with __, and a workload in a platform namespace is already in the
 * platform services line, whatever its app label says. Each cost is multiplied
 * by the price factor.
 */
function appTotals(
  totals: Record<string, number>,
  platformNamespaces: readonly string[],
  priceFactor: number,
): Record<string, Micros> {
  const usd: Record<string, number> = Object.create(null);
  for (const [key, cost] of Object.entries(totals)) {
    const [namespace, app = '__'] = key.split('/');
    if (!app.startsWith('__') && !platformNamespaces.includes(namespace)) {
      usd[app] = (usd[app] ?? 0) + cost;
    }
  }
  return Object.fromEntries(
    Object.entries(usd).map(([app, cost]) => [
      app,
      toMicros(cost * priceFactor),
    ]),
  );
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function isBillLines(value: unknown): value is BillLine[] {
  return (
    Array.isArray(value) &&
    value.every(
      line =>
        isRecord(line) &&
        typeof line.service === 'string' &&
        typeof line.usageType === 'string' &&
        Number.isInteger(line.amount),
    )
  );
}

function isBillDays(value: unknown): value is BillDay[] {
  return (
    Array.isArray(value) &&
    value.every(
      day =>
        isRecord(day) &&
        typeof day.date === 'string' &&
        Array.isArray(day.services) &&
        day.services.every(
          entry =>
            isRecord(entry) &&
            typeof entry.service === 'string' &&
            Number.isInteger(entry.amount),
        ),
    )
  );
}

type OpenMonthBill = { lines: BillLine[]; days: BillDay[] };

function isOpenMonthBill(value: unknown): value is OpenMonthBill {
  return isRecord(value) && isBillLines(value.lines) && isBillDays(value.days);
}

/** The value, or undefined when the read fails or takes longer than `ms`. */
async function readWithin(
  read: Promise<unknown>,
  ms: number,
): Promise<unknown> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<undefined>(resolve => {
    timer = setTimeout(() => resolve(undefined), ms);
  });
  try {
    return await Promise.race([read.catch(() => undefined), late]);
  } finally {
    clearTimeout(timer);
  }
}

/** Reads a part of the bill through the cache, since every Cost Explorer request is charged. */
async function cachedBill<T>(
  deps: CostPerAppDeps,
  kind: 'bill' | 'bill-days' | 'open-month',
  period: BillPeriod,
  isValid: (value: unknown) => value is T,
  read: (query: BillQuery) => Promise<T>,
): Promise<T> {
  const { linkedAccountId } = deps.config;
  // The split needs dollars; a usage metric counts units, not cost.
  const costMetric =
    deps.costMetric === 'NormalizedUsageAmount'
      ? 'UnblendedCost'
      : deps.costMetric;
  const key = [
    `cost-per-app:${kind}`,
    deps.billCache?.account,
    costMetric,
    linkedAccountId ?? 'all',
    period.from,
    period.to,
  ].join(':');
  const cached = deps.billCache
    ? await readWithin(
        deps.billCache.cache.get(key),
        deps.billCache.readTimeoutMs,
      )
    : undefined;
  if (isValid(cached)) {
    return cached;
  }
  const value = await read({
    costExplorer: deps.costExplorer,
    period,
    costMetric,
    linkedAccountId,
  });
  await deps.billCache?.cache
    .set(key, value as Parameters<CacheService['set']>[1], {
      ttl: deps.billCache.ttlMs,
    })
    .catch(() => undefined);
  return value;
}

function monthPeriod(month: string): BillPeriod {
  const { start, end } = monthWindow(month);
  return { from: start, to: end };
}

function todayOf(deps: CostPerAppDeps): string {
  return utcDay(deps.now?.() ?? Date.now());
}

/** True for the whole calendar month that is still in progress. */
function isOpenMonth(period: BillPeriod, today: string): boolean {
  const open = monthPeriod(today.slice(0, 7));
  return period.from === open.from && period.to === open.to;
}

/**
 * The bill of the month in progress grows during the day. Its lines and its
 * days are read and kept together, so the two always add up to the same total.
 */
function openMonthBill(
  deps: CostPerAppDeps,
  period: BillPeriod,
): Promise<OpenMonthBill> {
  return cachedBill(
    deps,
    'open-month',
    period,
    isOpenMonthBill,
    async query => {
      const [lines, days] = await Promise.all([
        billLines(query),
        billDays(query),
      ]);
      return { lines, days };
    },
  );
}

/** The bill of the month, with its days while the month is open and they can be read. */
async function monthBill(
  deps: CostPerAppDeps,
  month: string,
): Promise<{ lines: BillLine[]; days?: BillDay[] }> {
  const period = monthPeriod(month);
  if (isOpenMonth(period, todayOf(deps))) {
    try {
      return await openMonthBill(deps, period);
    } catch {
      // The report needs only the lines. A failed read of the days is an error
      // of the daily chart, so the lines are read on their own.
    }
  }
  return {
    lines: await cachedBill(deps, 'bill', period, isBillLines, billLines),
  };
}

function isMachine({ service }: { service: string }): boolean {
  return service === EC2_INSTANCES_SERVICE;
}

/**
 * The bill's machines and the cluster over the same days. A closed month takes
 * the month's average day, since its bill by day would be one more charged
 * request. The bill of an open month lags and its last day can be partial, so
 * only the days before the last one with a machine count, and none without the
 * bill by day.
 */
function sameDaysOf(options: {
  bill: { lines: BillLine[]; days?: BillDay[] };
  usageDays: DayUsage[];
  usage: PeriodUsage;
  periodDays: number;
  open: boolean;
}) {
  const { bill, usageDays, usage, periodDays, open } = options;
  if (!open) {
    const machines = fromMicros(sumLines(bill.lines, isMachine));
    return {
      usage,
      machinesUsd:
        periodDays > 0 ? (machines * usage.clusterDays) / periodDays : 0,
    };
  }
  const measured = new Set(usageDays.filter(isMeasured).map(({ day }) => day));
  const billed = (bill.days ?? [])
    .filter(({ services }) => services.some(isMachine))
    .slice(0, -1)
    .filter(({ date }) => measured.has(date));
  const billedDates = new Set(billed.map(({ date }) => date));
  return {
    usage: combineDays(usageDays.filter(({ day }) => billedDates.has(day))),
    machinesUsd: fromMicros(
      sumMicros(
        billed.flatMap(({ services }) =>
          services.filter(isMachine).map(({ amount }) => amount),
        ),
      ),
    ),
  };
}

/** The account's bill by day and service, for any period. */
export async function fetchBillDays(
  deps: CostPerAppDeps,
  period: BillPeriod,
): Promise<BillDay[]> {
  return isOpenMonth(period, todayOf(deps))
    ? (await openMonthBill(deps, period)).days
    : cachedBill(deps, 'bill-days', period, isBillDays, billDays);
}

export async function fetchCostInputs(
  deps: CostPerAppDeps,
  month: string,
  store: Pick<UsageStore, 'getDays'>,
): Promise<CostInputs> {
  const { config } = deps;
  const window = monthWindow(month);
  // A day is stored once it has closed, so an open month runs up to yesterday.
  const today = todayOf(deps);
  const periodEnd = window.end < today ? window.end : today;
  const periodDays =
    window.start < periodEnd ? daysBetween(window.start, periodEnd).length : 0;

  const [bill, days] = await Promise.all([
    monthBill(deps, month),
    periodDays > 0
      ? store.getDays(window.start, periodEnd)
      : Promise.resolve<DayUsage[]>([]),
  ]);
  const { lines } = bill;
  const usage = combineDays(days);
  const databaseApp = (datname: string) =>
    appFromDatabase(datname, config.environments, config.databaseTemplate);

  const namespaces = namespaceTotals(usage.openCostDirect);
  const platformByNamespace = Object.fromEntries(
    config.platformNamespaces.map(namespace => [
      namespace,
      namespaces[namespace] ?? 0,
    ]),
  );
  const platformUsd = Object.values(platformByNamespace).reduce(
    (sum, cost) => sum + cost,
    0,
  );
  // The other metrics leave the fee of a Savings Plan or of a reservation out of
  // the machines, so a covered machine would look free.
  const machinesHaveTheirPrice = ['AmortizedCost', 'NetAmortizedCost'].includes(
    deps.costMetric,
  );
  const compared = sameDaysOf({
    bill,
    usageDays: days,
    usage,
    periodDays,
    open: isOpenMonth(monthPeriod(month), today),
  });
  const priceFactor = clusterPriceFactor({
    direct: compared.usage.openCostDirect,
    withIdle: compared.usage.openCostWithIdle,
    machinesUsd: machinesHaveTheirPrice ? compared.machinesUsd : 0,
  });
  const appCosts = (costs: Record<string, number>, factor: number) =>
    appTotals(costs, config.platformNamespaces, factor);

  // The size of a database is its byte-hours over the hours it was measured.
  const databaseHours = usage.databaseDays * HOURS_PER_DAY;
  const sizeBytes = Object.fromEntries(
    Object.entries(sumByApp(usage.databaseByteHours, databaseApp)).map(
      ([app, byteHours]) => [
        app,
        databaseHours > 0 ? byteHours / databaseHours : 0,
      ],
    ),
  );
  const bytes = sumByApp(usage.volumeByteHours, namespace =>
    appFromNamespace(namespace, config.environments, config.namespaceTemplate),
  );

  const rdsTotal = sumLines(lines, line => line.service === RDS_SERVICE);
  const rdsInstance = sumLines(
    lines,
    line =>
      line.service === RDS_SERVICE && line.usageType.includes('InstanceUsage'),
  );

  let server: DatabaseServerSplit | null = null;
  if (config.databaseVcpus !== undefined && usage.databaseDays > 0) {
    server = splitDatabaseServer({
      hours: databaseHours,
      vcpus: config.databaseVcpus,
      instanceCost: rdsInstance,
      samples: usage.databaseLoad,
      appOf: databaseApp,
    });
  }

  return {
    billTotal: sumMicros(lines.map(line => line.amount)),
    cluster: {
      machines: sumLines(lines, isMachine),
      controlPlane: sumLines(lines, line =>
        EKS_SERVICES.includes(line.service),
      ),
      usage: clusterUsage({
        direct: usage.openCostDirect,
        withIdle: usage.openCostWithIdle,
        // A share of OpenCost's capacity, so at OpenCost's own price.
        apps: fromMicros(
          sumMicros(Object.values(appCosts(usage.openCostDirect, 1))),
        ),
        platformByNamespace,
      }),
    },
    clusterAvailable: usage.clusterDays > 0,
    clusterDirect: appCosts(usage.openCostDirect, priceFactor),
    clusterWithIdle: appCosts(usage.openCostWithIdle, priceFactor),
    platformServices: toMicros(platformUsd * priceFactor),
    database: {
      instance: rdsInstance,
      storage: (rdsTotal - rdsInstance) as Micros,
      server,
      sizeBytes,
      idleRule: config.databaseIdle,
    },
    files: {
      available: usage.filesDays > 0,
      total: sumLines(lines, line => line.service === EFS_SERVICE),
      weights: bytes,
    },
    sharedAws: sumLines(lines, line =>
      config.sharedServices.includes(line.service),
    ),
    coverage: {
      periodDays,
      clusterDays: usage.clusterDays,
      databaseDays: usage.databaseDays,
      databaseLoadHours: new Set(usage.databaseLoad.map(({ hour }) => hour))
        .size,
      filesDays: usage.filesDays,
    },
  };
}

export function createCostPerAppSource(
  deps: CostPerAppDeps,
  store: Pick<UsageStore, 'getDays'>,
): CostPerAppSource {
  return {
    getReport: async month =>
      buildCostPerApp(await fetchCostInputs(deps, month, store)),
    getBill: period => fetchBillDays(deps, period),
  };
}
