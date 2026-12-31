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

import { DatabaseIdleRule } from '../config/types';
import { Micros, splitByWeight, sumMicros } from './allocate';
import {
  buildCostPerApp,
  CostInputs,
  CostPerAppReport,
  DatabaseInputs,
  sortRows,
  AppCost,
} from './costPerApp';
import { DatabaseServerSplit } from './databaseServer';
import { fixtureInputs, usd } from './fixtures';

function ok(micros: Micros) {
  return { status: 'ok', amount: micros };
}

const UNAVAILABLE = { status: 'unavailable' };

function rowFor(report: CostPerAppReport, app: string) {
  const row = report.rows.find(candidate => candidate.app === app);
  if (!row) {
    throw new Error(`no row for ${app}`);
  }
  return row;
}

/** The app totals, the platform total and not assigned: together they are the bill. */
function sumOfParts(report: CostPerAppReport): Micros {
  return sumMicros([
    ...report.rows.map(row => row.total as Micros),
    report.platform.total as Micros,
    report.unassigned.total as Micros,
  ]);
}

const busyServer: DatabaseServerSplit = {
  vcpus: 2,
  usedByApp: { 'app-a': usd(4), 'app-b': usd(12) },
  avgActiveSessions: { 'app-a': 0.5, 'app-b': 1.5 },
  usedByOther: usd(2),
  unused: usd(6),
};

/** A month of 24 dollars on the server: 16 used by the apps, 2 by others, 6 unused. */
function busyMonth(idleRule: DatabaseIdleRule): CostInputs {
  return fixtureInputs({
    database: {
      instance: usd(24),
      storage: usd(4),
      server: busyServer,
      sizeBytes: { 'app-a': 1_000_000_000, 'app-b': 1_000_000_000 },
      idleRule,
    },
  });
}

/** A database with no cost and no load, so the apps' amounts come from the cluster and the files alone. */
const idleDatabase: DatabaseInputs = {
  instance: usd(0),
  storage: usd(0),
  server: {
    vcpus: 2,
    usedByApp: {},
    avgActiveSessions: {},
    usedByOther: usd(0),
    unused: usd(0),
  },
  sizeBytes: {},
  idleRule: 'platform',
};

describe('splitByWeight', () => {
  it('divides a total into parts that add up to it exactly', () => {
    const parts = splitByWeight(10 as Micros, { a: 1, b: 1, c: 1 });

    expect(parts).toEqual({ a: 4, b: 3, c: 3 });
    expect(sumMicros(Object.values(parts))).toBe(10);
  });

  it('assigns nothing when no key has a positive weight', () => {
    expect(splitByWeight(usd(5), { a: 0, b: 0 })).toEqual({});
  });

  it('rejects a negative weight', () => {
    expect(() => splitByWeight(usd(5), { a: -1, b: 1 })).toThrow(RangeError);
  });
});

describe('buildCostPerApp', () => {
  it('builds each app line from its source and split', () => {
    const report = buildCostPerApp(fixtureInputs());

    expect(rowFor(report, 'app-a').amounts).toEqual({
      clusterDirect: ok(usd(10)),
      idle: ok(usd(4)),
      database: ok(usd(7)),
      files: ok(usd(0.5)),
    });
    expect(rowFor(report, 'app-b').amounts).toEqual({
      clusterDirect: ok(usd(30)),
      idle: ok(usd(12)),
      database: ok(usd(17)),
      files: ok(usd(1.5)),
    });
    expect(rowFor(report, 'app-a').databaseAndFiles).toBe(usd(7.5));
    expect(rowFor(report, 'app-a').total).toBe(usd(21.5));
    expect(rowFor(report, 'app-b').databaseAndFiles).toBe(usd(18.5));
    expect(rowFor(report, 'app-b').total).toBe(usd(60.5));
  });

  it('makes the app rows, the platform and not assigned add up to the bill', () => {
    const report = buildCostPerApp(fixtureInputs());

    expect(report.platform.total).toBe(usd(14));
    expect(report.unassigned.total).toBe(usd(4));
    expect(report.unassigned.databaseAndFiles).toBe(usd(0));
    expect(report.unassigned.amounts.database).toEqual(ok(usd(0)));
    expect(report.unassigned.amounts.clusterDirect).toEqual(UNAVAILABLE);
    expect(sumOfParts(report)).toBe(report.bill);
  });

  it('under the platform rule, leaves unused capacity in Unassigned and gives the apps none of it', () => {
    const report = buildCostPerApp(busyMonth('platform'));

    expect(rowFor(report, 'app-a').amounts.database).toEqual(ok(usd(6)));
    expect(rowFor(report, 'app-b').amounts.database).toEqual(ok(usd(14)));
    expect(rowFor(report, 'app-a').database?.idle).toBe(usd(0));
    expect(report.unassigned.amounts.database).toEqual(ok(usd(8)));
    expect(sumOfParts(report)).toBe(report.bill);
  });

  it('under the share rule, divides unused capacity among the apps by their used server cost', () => {
    const report = buildCostPerApp(busyMonth('share'));

    expect(rowFor(report, 'app-a').database).toEqual({
      server: usd(4),
      idle: usd(1.5),
      data: usd(2),
      avgActiveSessions: 0.5,
      capacityShare: 4 / 24,
      sizeBytes: 1_000_000_000,
    });
    expect(rowFor(report, 'app-b').database?.idle).toBe(usd(4.5));
    expect(rowFor(report, 'app-a').amounts.database).toEqual(ok(usd(7.5)));
    expect(rowFor(report, 'app-b').amounts.database).toEqual(ok(usd(18.5)));
    expect(report.unassigned.amounts.database).toEqual(ok(usd(2)));
    expect(sumOfParts(report)).toBe(report.bill);
  });

  it('reports the server once, with its cost, its unused share and the rule in force', () => {
    const report = buildCostPerApp(busyMonth('platform'));

    expect(report.databaseServer).toEqual({
      instanceCost: usd(24),
      dataCost: usd(4),
      usedByApps: usd(16),
      usedByOther: usd(2),
      unused: usd(6),
      unusedShare: 0.25,
      vcpus: 2,
      idleRule: 'platform',
      totalSizeBytes: 2_000_000_000,
    });
  });

  it('leaves unused capacity not assigned when no app used the database, under either rule', () => {
    for (const idleRule of ['platform', 'share'] as const) {
      const report = buildCostPerApp(
        fixtureInputs({
          database: {
            instance: usd(20),
            storage: usd(4),
            server: {
              vcpus: 2,
              usedByApp: {},
              avgActiveSessions: {},
              usedByOther: usd(0),
              unused: usd(20),
            },
            sizeBytes: { 'app-a': 1_000_000_000, 'app-b': 1_000_000_000 },
            idleRule,
          },
        }),
      );

      expect(rowFor(report, 'app-a').amounts.database).toEqual(ok(usd(2)));
      expect(rowFor(report, 'app-b').amounts.database).toEqual(ok(usd(2)));
      expect(report.unassigned.amounts.database).toEqual(ok(usd(20)));
      expect(report.unassigned.databaseAndFiles).toBe(usd(20));
      expect(report.unassigned.total).toBe(usd(24));
    }
  });

  it('marks database lines unavailable, never zero, when the server could not be measured', () => {
    const report = buildCostPerApp(
      fixtureInputs({
        database: {
          instance: usd(20),
          storage: usd(4),
          server: null,
          sizeBytes: {},
          idleRule: 'platform',
        },
      }),
    );

    expect(rowFor(report, 'app-a').amounts.database).toEqual(UNAVAILABLE);
    expect(rowFor(report, 'app-a').database).toBeNull();
    expect(rowFor(report, 'app-a').databaseAndFiles).toBeNull();
    expect(report.unassigned.amounts.database).toEqual(UNAVAILABLE);
    expect(report.unassigned.databaseAndFiles).toBeNull();
    expect(report.databaseServer).toBeNull();
  });

  it('leaves an unmeasured database and files out of the app totals and their cost in not assigned', () => {
    const base = fixtureInputs();
    const report = buildCostPerApp(
      fixtureInputs({
        database: { ...base.database, server: null, sizeBytes: {} },
        files: { ...base.files, available: false, weights: {} },
      }),
    );

    expect(rowFor(report, 'app-a').total).toBe(usd(14));
    expect(rowFor(report, 'app-b').total).toBe(usd(42));
    expect(report.unassigned.total).toBe(usd(30));
    expect(sumOfParts(report)).toBe(report.bill);
  });

  it('reports zero shares, not NaN, when the month has no instance cost', () => {
    const report = buildCostPerApp(
      fixtureInputs({
        database: {
          instance: usd(0),
          storage: usd(0),
          server: {
            vcpus: 2,
            usedByApp: {},
            avgActiveSessions: {},
            usedByOther: usd(0),
            unused: usd(0),
          },
          sizeBytes: {},
          idleRule: 'platform',
        },
      }),
    );

    expect(report.databaseServer?.unusedShare).toBe(0);
  });

  it('keeps the bill exact when a split leaves leftover micros', () => {
    const report = buildCostPerApp(
      fixtureInputs({
        billTotal: usd(50),
        clusterDirect: { a: usd(1), b: usd(1), c: usd(1) },
        clusterWithIdle: { a: usd(1), b: usd(1), c: usd(1) },
        platformServices: usd(10),
        sharedAws: usd(0),
        database: idleDatabase,
        files: {
          available: true,
          total: usd(10),
          weights: { a: 1, b: 1, c: 1 },
        },
      }),
    );

    const filesTotal = sumMicros(
      report.rows.map(row => {
        const value = row.amounts.files;
        return value.status === 'ok' ? value.amount : (0 as Micros);
      }),
    );
    expect(filesTotal).toBe(usd(10));
    expect(report.unassigned.amounts.files).toEqual(ok(usd(0)));
    expect(sumOfParts(report)).toBe(report.bill);
  });
});

describe('sortRows', () => {
  it('puts an unavailable total last and breaks a tie by app name, whatever the input order', () => {
    const row = (app: string, total: Micros | null) =>
      ({ app, total, databaseAndFiles: total } as AppCost);

    const order = (rows: AppCost[]) =>
      sortRows(rows, 'total').map(sorted => sorted.app);

    expect(
      order([row('app-a', null), row('app-c', usd(5)), row('app-b', usd(5))]),
    ).toEqual(['app-b', 'app-c', 'app-a']);
    expect(order([row('app-b', usd(5)), row('app-a', null)])).toEqual([
      'app-b',
      'app-a',
    ]);
  });

  it('orders by total, largest first', () => {
    const report = buildCostPerApp(fixtureInputs());

    expect(sortRows(report.rows, 'total').map(row => row.app)).toEqual([
      'app-b',
      'app-a',
    ]);
  });

  it('puts apps with an unavailable value last, breaking ties by app name', () => {
    const report = buildCostPerApp(
      fixtureInputs({
        database: {
          instance: usd(20),
          storage: usd(4),
          server: null,
          sizeBytes: {},
          idleRule: 'platform',
        },
      }),
    );

    expect(
      sortRows(report.rows, 'databaseAndFiles').map(row => row.app),
    ).toEqual(['app-a', 'app-b']);
  });
});

describe('buildCostPerApp without cluster data', () => {
  it('leaves the not assigned total unknown without cluster data, even when no app has a line', () => {
    const base = fixtureInputs();
    const report = buildCostPerApp(
      fixtureInputs({
        clusterAvailable: false,
        clusterDirect: {},
        clusterWithIdle: {},
        database: { ...base.database, server: null, sizeBytes: {} },
        files: { available: false, total: usd(0), weights: {} },
      }),
    );

    expect(report.rows).toEqual([]);
    expect(report.unassigned.total).toBeNull();
  });

  it("leaves an app's cluster lines unavailable, never zero, and keeps its database and files lines", () => {
    const report = buildCostPerApp(
      fixtureInputs({
        clusterAvailable: false,
        clusterDirect: {},
        clusterWithIdle: {},
      }),
    );

    const appA = rowFor(report, 'app-a');
    expect(appA.amounts).toEqual({
      clusterDirect: UNAVAILABLE,
      idle: UNAVAILABLE,
      database: ok(usd(7)),
      files: ok(usd(0.5)),
    });
    expect(appA.databaseAndFiles).toBe(usd(7.5));
    expect(appA.total).toBeNull();
    expect(report.unassigned.total).toBeNull();
    expect(report.platform.services).toEqual(UNAVAILABLE);
  });
});

describe('the platform line', () => {
  it('holds the platform services and the shared AWS services, not divided among the apps', () => {
    const report = buildCostPerApp(fixtureInputs());

    expect(report.platform).toEqual({
      services: ok(usd(8)),
      sharedAws: ok(usd(6)),
      total: usd(14),
    });
    for (const row of report.rows) {
      expect(Object.keys(row.amounts).sort()).toEqual(
        ['clusterDirect', 'database', 'files', 'idle'].sort(),
      );
    }
  });

  it('keeps the platform services and total unknown without cluster data, and the shared AWS services known', () => {
    const report = buildCostPerApp(
      fixtureInputs({
        clusterAvailable: false,
        clusterDirect: {},
        clusterWithIdle: {},
      }),
    );

    expect(report.platform).toEqual({
      services: UNAVAILABLE,
      sharedAws: ok(usd(6)),
      total: null,
    });
    expect(report.unassigned.total).toBeNull();
  });

  it('gives an app only the cost it consumes, and keeps the platform and not assigned in the bill', () => {
    const report = buildCostPerApp(
      fixtureInputs({
        billTotal: usd(50),
        clusterDirect: { 'app-a': usd(1), 'app-b': usd(2) },
        clusterWithIdle: { 'app-a': usd(1), 'app-b': usd(2) },
        platformServices: usd(10),
        sharedAws: usd(0),
        database: idleDatabase,
        files: { available: true, total: usd(0), weights: {} },
      }),
    );

    expect(rowFor(report, 'app-a').total).toBe(usd(1));
    expect(rowFor(report, 'app-b').total).toBe(usd(2));
    expect(report.platform.total).toBe(usd(10));
    expect(report.unassigned.total).toBe(usd(37));
    expect(sumOfParts(report)).toBe(report.bill);
  });
});
