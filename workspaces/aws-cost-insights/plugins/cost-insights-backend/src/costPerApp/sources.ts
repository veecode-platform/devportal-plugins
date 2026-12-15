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
import { CostInsightsAwsConfigCostPerApp } from '../config/types';
import { Micros, sumMicros, toMicros } from './allocate';
import { buildCostPerApp, CostInputs } from './costPerApp';
import { DATABASE_LOAD, databaseLoadQuery } from './databaseLoad';
import { DatabaseServerSplit, splitDatabaseServer } from './databaseServer';
import { CostPerAppSource, CostSourceError, CostSourceName } from './router';

const RDS_SERVICE = 'Amazon Relational Database Service';
const EFS_SERVICE = 'Amazon Elastic File System';
const RESERVED_NAMESPACE_PREFIX = 'apps';
/** The app part of a database name, as the database naming rule writes it. */
const APP_NAME = '[a-z][a-z0-9-]{1,32}[a-z0-9]';

export type JsonGetter = (
  url: string,
  source: CostSourceName,
) => Promise<unknown>;

export type CostPerAppDeps = {
  config: CostInsightsAwsConfigCostPerApp;
  costMetric: string;
  costExplorer: Pick<CostExplorerClient, 'send'>;
  /** Epoch milliseconds for "now"; a month still in progress is measured up to this hour. */
  now?: () => number;
};

export async function getJson(
  url: string,
  source: CostSourceName,
): Promise<unknown> {
  let response: Response;
  try {
    response = await fetch(url);
  } catch {
    throw new CostSourceError(source, `${source} inacessível`);
  }
  if (!response.ok) {
    throw new CostSourceError(source, `${source} respondeu ${response.status}`);
  }
  try {
    return await response.json();
  } catch {
    throw new CostSourceError(source, `${source} devolveu um corpo inválido`);
  }
}

function requireUrl(value: string | undefined, source: CostSourceName): string {
  if (!value) {
    throw new CostSourceError(source, `${source} sem endereço configurado`);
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

/** Whole hours of the month that have passed by now; a month that has ended is all of its hours. */
export function hoursMeasured(window: MonthWindow, nowMs: number): number {
  const passed =
    Math.min(window.endEpochSeconds, nowMs / 1000) - window.startEpochSeconds;
  return Math.max(0, Math.floor(passed / DATABASE_LOAD.hourSeconds));
}

/** The app is the part before _<environment>, as in the database naming rule. */
export function appFromDatabase(
  datname: string,
  environments: readonly string[],
): string | undefined {
  return new RegExp(`^(${APP_NAME})_(${environments.join('|')})$`).exec(
    datname,
  )?.[1];
}

/** The app is the part before -<environment>; the shared apps namespace names no app. */
export function appFromNamespace(
  namespace: string,
  environments: readonly string[],
): string | undefined {
  const app = new RegExp(`^(.+)-(${environments.join('|')})$`).exec(
    namespace,
  )?.[1];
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
  serverSelector: string,
  range: string,
): string {
  const matchers = [
    `datname=~"^${APP_NAME}_(${environments.join('|')})$"`,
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
    throw new CostSourceError('opencost', 'OpenCost sem alocações no período');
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
    `${baseUrl}/api/v1/${path}?${new URLSearchParams(params).toString()}`,
    'thanos',
  )) as ThanosBody;
  const result = body?.data?.result;
  if (body?.status !== 'success' || !result) {
    throw new CostSourceError('thanos', 'Thanos sem resultado de consulta');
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

export type BillLine = { service: string; usageType: string; amount: Micros };

/** The month's bill for the account, by service and usage type. */
export async function billLines(
  costExplorer: Pick<CostExplorerClient, 'send'>,
  window: MonthWindow,
  costMetric: string,
  linkedAccountId: string | undefined,
): Promise<BillLine[]> {
  const lines: BillLine[] = [];
  let nextPageToken: string | undefined;
  do {
    let response: GetCostAndUsageCommandOutput;
    try {
      response = await costExplorer.send(
        new GetCostAndUsageCommand({
          NextPageToken: nextPageToken,
          TimePeriod: { Start: window.start, End: window.end },
          Granularity: Granularity.MONTHLY,
          Metrics: [costMetric],
          GroupBy: [
            { Type: GroupDefinitionType.DIMENSION, Key: 'SERVICE' },
            { Type: GroupDefinitionType.DIMENSION, Key: 'USAGE_TYPE' },
          ],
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
      throw new CostSourceError('aws-bill', 'Cost Explorer indisponível');
    }
    for (const result of response.ResultsByTime ?? []) {
      for (const group of result.Groups ?? []) {
        const [service = '', usageType = ''] = group.Keys ?? [];
        const amount = Number(group.Metrics?.[costMetric]?.Amount ?? 0);
        lines.push({ service, usageType, amount: toMicros(amount) });
      }
    }
    nextPageToken = response.NextPageToken;
  } while (nextPageToken);
  return lines;
}

function sumLines(
  lines: BillLine[],
  keep: (line: BillLine) => boolean,
): Micros {
  return sumMicros(lines.filter(keep).map(line => line.amount));
}

function sumByApp(
  samples: ThanosSample[],
  appOf: (labels: Record<string, string>) => string | undefined,
): Record<string, number> {
  const totals: Record<string, number> = Object.create(null);
  for (const sample of samples) {
    const app = appOf(sample.labels);
    if (app) {
      totals[app] = (totals[app] ?? 0) + sample.value;
    }
  }
  return totals;
}

/**
 * Cost per app from OpenCost's namespace/app keys. OpenCost's own buckets
 * start with __, and a workload in a platform namespace is already in the
 * platform services line, whatever its app label says.
 */
function appTotals(
  totals: Record<string, number>,
  platformNamespaces: readonly string[],
): Record<string, Micros> {
  const usd: Record<string, number> = Object.create(null);
  for (const [key, cost] of Object.entries(totals)) {
    const [namespace, app = '__'] = key.split('/');
    if (!app.startsWith('__') && !platformNamespaces.includes(namespace)) {
      usd[app] = (usd[app] ?? 0) + cost;
    }
  }
  return Object.fromEntries(
    Object.entries(usd).map(([app, cost]) => [app, toMicros(cost)]),
  );
}

export async function fetchCostInputs(
  deps: CostPerAppDeps,
  month: string,
  getter: JsonGetter = getJson,
): Promise<CostInputs> {
  const { config } = deps;
  const window = monthWindow(month);
  const openCostUrl = requireUrl(config.opencostBaseUrl, 'opencost');
  const thanosUrl = requireUrl(config.thanosBaseUrl, 'thanos');
  const appAggregate = `namespace,label:${config.opencostLabelKey}`;
  const hours = hoursMeasured(window, deps.now?.() ?? Date.now());
  const { hourSeconds } = DATABASE_LOAD;
  const monthStart = window.startEpochSeconds;
  const measuredEnd = monthStart + hours * hourSeconds;
  // One point per measured hour, whichever way Thanos treats the left edge.
  const sizeRange = `${hours * hourSeconds - 1}s`;
  const sizesAt = (query: string) =>
    hours === 0
      ? Promise.resolve<ThanosSample[]>([])
      : thanosInstant(getter, thanosUrl, query, measuredEnd);
  const serverSelector = config.databaseMetricSelector;
  // The split needs dollars; a usage metric counts units, not cost.
  const billMetric =
    deps.costMetric === 'NormalizedUsageAmount'
      ? 'UnblendedCost'
      : deps.costMetric;

  const [direct, withIdle, namespaces, lines, dbSize, dbLoad, volumeBytes] =
    await Promise.all([
      openCostTotals(getter, openCostUrl, window, appAggregate, false),
      openCostTotals(getter, openCostUrl, window, appAggregate, true),
      openCostTotals(getter, openCostUrl, window, 'namespace', false),
      billLines(deps.costExplorer, window, billMetric, config.linkedAccountId),
      sizesAt(
        databaseSizeQuery(config.environments, serverSelector, sizeRange),
      ),
      hours === 0
        ? Promise.resolve<ThanosSeries[]>([])
        : thanosRange(
            getter,
            thanosUrl,
            databaseLoadQuery(serverSelector),
            monthStart + hourSeconds,
            measuredEnd,
            hourSeconds,
          ),
      sizesAt(volumeBytesQuery(config.volumeStorageClass, sizeRange)),
    ]);

  const platformUsd = config.platformNamespaces.reduce(
    (sum, namespace) => sum + (namespaces[namespace] ?? 0),
    0,
  );

  // The size of a database is its byte-hours over the hours measured.
  const sizeBytes = Object.fromEntries(
    Object.entries(
      sumByApp(dbSize, labels =>
        appFromDatabase(labels.datname ?? '', config.environments),
      ),
    ).map(([app, byteHours]) => [app, hours > 0 ? byteHours / hours : 0]),
  );
  const bytes = sumByApp(volumeBytes, labels =>
    appFromNamespace(labels.namespace ?? '', config.environments),
  );

  const rdsTotal = sumLines(lines, line => line.service === RDS_SERVICE);
  const rdsInstance = sumLines(
    lines,
    line =>
      line.service === RDS_SERVICE && line.usageType.includes('InstanceUsage'),
  );

  // The point at each hour's end covers the hour before it, so the first
  // point of the month is the hour after its start.
  const samples = dbLoad.flatMap(series => {
    const datname = series.labels[DATABASE_LOAD.datnameLabel] ?? '';
    return series.points.map(([timestamp, sessions]) => ({
      datname,
      hour: Math.round((timestamp - monthStart) / hourSeconds) - 1,
      sessions,
    }));
  });

  let server: DatabaseServerSplit | null = null;
  if (config.databaseVcpus !== undefined && dbSize.length > 0) {
    server = splitDatabaseServer({
      hours,
      vcpus: config.databaseVcpus,
      instanceCost: rdsInstance,
      samples,
      appOf: datname => appFromDatabase(datname, config.environments),
    });
  }

  return {
    billTotal: sumMicros(lines.map(line => line.amount)),
    clusterDirect: appTotals(direct, config.platformNamespaces),
    clusterWithIdle: appTotals(withIdle, config.platformNamespaces),
    platformServices: toMicros(platformUsd),
    database: {
      instance: rdsInstance,
      storage: (rdsTotal - rdsInstance) as Micros,
      server,
      sizeBytes,
      idleRule: config.databaseIdle,
    },
    files: {
      available: volumeBytes.length > 0,
      total: sumLines(lines, line => line.service === EFS_SERVICE),
      weights: bytes,
    },
    sharedAws: sumLines(lines, line =>
      config.sharedServices.includes(line.service),
    ),
  };
}

export function createCostPerAppSource(
  deps: CostPerAppDeps,
  getter: JsonGetter = getJson,
): CostPerAppSource {
  return {
    getReport: async month =>
      buildCostPerApp(await fetchCostInputs(deps, month, getter)),
  };
}
