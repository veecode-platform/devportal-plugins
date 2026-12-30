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

import { compareKeys, Micros, splitByWeight, sumMicros } from './allocate';
import { DatabaseIdleRule } from '../config/types';
import { ClusterUsage } from './clusterUsage';
import { DatabaseServerSplit } from './databaseServer';

export const COST_LINE_KEYS = [
  'clusterDirect',
  'idle',
  'database',
  'files',
] as const;

export type CostLineKey = (typeof COST_LINE_KEYS)[number];

export type CostLineSource = 'opencost' | 'aws-bill';
export type CostLineSplit = 'direct' | 'equal' | 'weight' | 'usage';

export type CostLineDefinition = {
  label: string;
  source: CostLineSource;
  split: CostLineSplit;
};

/**
 * Where each line's value comes from and how it is divided among apps.
 * The labels are English API metadata; the UI has its own translated names.
 */
export const COST_LINE_DEFINITIONS: Record<CostLineKey, CostLineDefinition> = {
  clusterDirect: {
    label: 'Cluster direct',
    source: 'opencost',
    split: 'direct',
  },
  idle: {
    label: 'Cluster idle',
    source: 'opencost',
    split: 'weight',
  },
  database: {
    label: 'Database',
    source: 'aws-bill',
    split: 'usage',
  },
  files: {
    label: 'Files',
    source: 'aws-bill',
    split: 'usage',
  },
};

/**
 * A line either has a value, or its source had no measurement for the month.
 * An unavailable line is never shown as zero.
 */
export type LineValue =
  | { status: 'ok'; amount: Micros }
  | { status: 'unavailable' };

export type CostAmounts = Record<CostLineKey, LineValue>;

export type DatabaseInputs = {
  /** The month's instance usage on the database server. */
  instance: Micros;
  /** Every other database line: storage, backup and I/O. */
  storage: Micros;
  /** Null when the server could not be measured for the month. */
  server: DatabaseServerSplit | null;
  sizeBytes: Readonly<Record<string, number>>;
  idleRule: DatabaseIdleRule;
};

/** How many days of the period each measured source covers. */
export type Coverage = {
  /** Days of the period: the whole month once it has closed, up to yesterday while it is open. */
  periodDays: number;
  /** Days with OpenCost data, behind the cluster, idle, platform and shared AWS lines. */
  clusterDays: number;
  /** Days, among the cluster days, with database sizes, behind the database line. */
  databaseDays: number;
  /** Hours of the database days with a load sample; the others take the average of these. */
  databaseLoadHours: number;
  /** Days, among the cluster days, with volume sizes, behind the files line. */
  filesDays: number;
};

/** What the account paid for the cluster, and who used it. */
export type ClusterCost = {
  /** Every EC2 instance on the bill; an instance outside the cluster is in it too. */
  machines: Micros;
  controlPlane: Micros;
  /** Null when no day of the period has cluster data. */
  usage: ClusterUsage | null;
};

export type CostInputs = {
  billTotal: Micros;
  cluster: ClusterCost;
  /** False when no day of the period has cluster data; the cluster-weighted lines are then unknown, never zero. */
  clusterAvailable: boolean;
  /** OpenCost's cost per app, times the price factor of the period, as in the two fields below. */
  clusterDirect: Readonly<Record<string, Micros>>;
  clusterWithIdle: Readonly<Record<string, Micros>>;
  /** The platform namespaces' cluster cost; the platform line, not divided among apps. */
  platformServices: Micros;
  database: DatabaseInputs;
  files: {
    available: boolean;
    total: Micros;
    weights: Readonly<Record<string, number>>;
  };
  /** The bill's shared services; the platform line, not divided among apps. */
  sharedAws: Micros;
  coverage: Coverage;
};

/** One app's part of the database line, in micros; the parts add up to the line. */
export type DatabaseDetail = {
  server: Micros;
  idle: Micros;
  data: Micros;
  avgActiveSessions: number;
  /** The app's used server cost as a share of the month's instance cost, 0..1. */
  capacityShare: number;
  sizeBytes: number;
};

/** The database server for the month, shared by every app's detail. */
export type DatabaseServer = {
  instanceCost: Micros;
  dataCost: Micros;
  usedByApps: Micros;
  usedByOther: Micros;
  unused: Micros;
  unusedShare: number;
  vcpus: number;
  idleRule: DatabaseIdleRule;
  totalSizeBytes: number;
};

export type AppCost = {
  app: string;
  amounts: CostAmounts;
  database: DatabaseDetail | null;
  databaseAndFiles: Micros | null;
  /** Null without cluster data. A database or files line with no measurement is left out. */
  total: Micros | null;
};

export type UnassignedCost = Omit<AppCost, 'app' | 'database'>;

/**
 * The platform's own cost, kept apart from the apps: the platform namespaces'
 * cluster cost and the bill's shared services. Neither is divided among apps.
 */
export type PlatformCost = {
  services: LineValue;
  sharedAws: LineValue;
  total: Micros | null;
};

export type CostPerAppReport = {
  bill: Micros;
  rows: AppCost[];
  platform: PlatformCost;
  unassigned: UnassignedCost;
  cluster: ClusterCost;
  databaseServer: DatabaseServer | null;
  coverage: Coverage;
};

const UNAVAILABLE: LineValue = { status: 'unavailable' };

function ok(amount: Micros): LineValue {
  return { status: 'ok', amount };
}

function valueWhen(available: boolean, amount: Micros): LineValue {
  return available ? ok(amount) : UNAVAILABLE;
}

function sumWhenAvailable(values: readonly LineValue[]): Micros | null {
  const amounts: Micros[] = [];
  for (const value of values) {
    if (value.status === 'unavailable') {
      return null;
    }
    amounts.push(value.amount);
  }
  return sumMicros(amounts);
}

/**
 * An app's total needs the cluster lines, which every app has. The database and
 * files lines join it when they were measured; when they were not, their cost
 * stays in not assigned, so the parts still add up to the bill.
 */
function appTotal(amounts: CostAmounts): Micros | null {
  const cluster = sumWhenAvailable([amounts.clusterDirect, amounts.idle]);
  if (cluster === null) {
    return null;
  }
  const measured = [amounts.database, amounts.files].map(value =>
    value.status === 'ok' ? value.amount : (0 as Micros),
  );
  return sumMicros([cluster, ...measured]);
}

function assignedTo(rows: readonly AppCost[], key: CostLineKey): Micros {
  return sumMicros(
    rows.map(row => {
      const value = row.amounts[key];
      return value.status === 'ok' ? value.amount : (0 as Micros);
    }),
  );
}

function shareOf(part: number, whole: number): number {
  return whole > 0 ? part / whole : 0;
}

function serverReport(
  database: DatabaseInputs,
  server: DatabaseServerSplit | null,
): DatabaseServer | null {
  if (server === null) {
    return null;
  }
  return {
    instanceCost: database.instance,
    dataCost: database.storage,
    usedByApps: sumMicros(Object.values(server.usedByApp)),
    usedByOther: server.usedByOther,
    unused: server.unused,
    unusedShare: shareOf(server.unused, database.instance),
    vcpus: server.vcpus,
    idleRule: database.idleRule,
    totalSizeBytes: Object.values(database.sizeBytes).reduce(
      (sum, bytes) => sum + bytes,
      0,
    ),
  };
}

function platformCost(inputs: CostInputs): PlatformCost {
  const services = valueWhen(inputs.clusterAvailable, inputs.platformServices);
  const sharedAws = ok(inputs.sharedAws);
  return {
    services,
    sharedAws,
    total: sumWhenAvailable([services, sharedAws]),
  };
}

export function buildCostPerApp(inputs: CostInputs): CostPerAppReport {
  const { database, files } = inputs;
  const server = database.server;

  const apps = [
    ...new Set([
      ...Object.keys(inputs.clusterDirect),
      ...Object.keys(inputs.clusterWithIdle),
      ...Object.keys(server?.usedByApp ?? {}),
      ...Object.keys(database.sizeBytes),
      ...Object.keys(files.weights),
    ]),
  ].sort(compareKeys);

  const idle: Readonly<Record<string, Micros>> =
    server !== null && database.idleRule === 'share'
      ? splitByWeight(server.unused, server.usedByApp)
      : {};
  const data = splitByWeight(database.storage, database.sizeBytes);
  const filesByApp = splitByWeight(files.total, files.weights);

  const cluster = inputs.clusterAvailable;
  const rows = apps.map((app): AppCost => {
    const direct = inputs.clusterDirect[app] ?? (0 as Micros);
    const withIdle = inputs.clusterWithIdle[app] ?? direct;

    const detail: DatabaseDetail | null =
      server === null
        ? null
        : {
            server: server.usedByApp[app] ?? (0 as Micros),
            idle: idle[app] ?? (0 as Micros),
            data: data[app] ?? (0 as Micros),
            avgActiveSessions: server.avgActiveSessions[app] ?? 0,
            capacityShare: shareOf(
              server.usedByApp[app] ?? 0,
              database.instance,
            ),
            sizeBytes: database.sizeBytes[app] ?? 0,
          };

    const amounts: CostAmounts = {
      clusterDirect: valueWhen(cluster, direct),
      idle: valueWhen(cluster, (withIdle - direct) as Micros),
      database:
        detail === null
          ? UNAVAILABLE
          : ok(sumMicros([detail.server, detail.idle, detail.data])),
      files: valueWhen(files.available, filesByApp[app] ?? (0 as Micros)),
    };

    return {
      app,
      amounts,
      database: detail,
      databaseAndFiles: sumWhenAvailable([amounts.database, amounts.files]),
      total: appTotal(amounts),
    };
  });

  const databaseKnown = server !== null;
  const databaseBill = (database.instance + database.storage) as Micros;
  const allTotalsKnown = rows.every(row => row.total !== null);
  const platform = platformCost(inputs);

  return {
    bill: inputs.billTotal,
    coverage: inputs.coverage,
    rows,
    platform,
    cluster: inputs.cluster,
    databaseServer: serverReport(database, server),
    unassigned: {
      amounts: {
        clusterDirect: UNAVAILABLE,
        idle: UNAVAILABLE,
        database: valueWhen(
          databaseKnown,
          (databaseBill - assignedTo(rows, 'database')) as Micros,
        ),
        files: valueWhen(
          files.available,
          (files.total - assignedTo(rows, 'files')) as Micros,
        ),
      },
      databaseAndFiles:
        databaseKnown && files.available
          ? ((databaseBill +
              files.total -
              assignedTo(rows, 'database') -
              assignedTo(rows, 'files')) as Micros)
          : null,
      total:
        allTotalsKnown && platform.total !== null
          ? ((inputs.billTotal -
              sumMicros(rows.map(row => row.total as Micros)) -
              platform.total) as Micros)
          : null,
    },
  };
}

export type CostPerAppSort = 'total' | 'databaseAndFiles';

function compareNullableDesc(a: Micros | null, b: Micros | null): number {
  if (a === null || b === null) {
    if (a === b) {
      return 0;
    }
    return a === null ? 1 : -1;
  }
  return b - a;
}

export function sortRows(
  rows: readonly AppCost[],
  by: CostPerAppSort,
): AppCost[] {
  return [...rows].sort(
    (a, b) => compareNullableDesc(a[by], b[by]) || compareKeys(a.app, b.app),
  );
}
