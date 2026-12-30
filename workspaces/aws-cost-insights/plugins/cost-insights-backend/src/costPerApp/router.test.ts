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

import express from 'express';
import request from 'supertest';
import { mockCredentials, mockServices } from '@backstage/backend-test-utils';
import { Entity } from '@backstage/catalog-model';
import { catalogServiceMock } from '@backstage/plugin-catalog-node/testUtils';
import { buildCostPerApp } from './costPerApp';
import { fixtureInputs, usd } from './fixtures';
import {
  CostPerAppAccess,
  createCostPerAppRouter,
  CostPerAppSource,
  CostSourceError,
  ownerRouteEntityRef,
  setCostPerAppAccess,
} from './router';

function component(name: string): Entity {
  return {
    apiVersion: 'backstage.io/v1alpha1',
    kind: 'Component',
    metadata: { name, namespace: 'default' },
  };
}

// app-x is in the catalog but has no row in the fixture report.
const CATALOG = [component('app-a'), component('app-b'), component('app-x')];

// The access stands in for the /v1 gate's decision; null means the gate left
// none.
function appWith(
  source: CostPerAppSource,
  entities: Entity[] = CATALOG,
  access: CostPerAppAccess | null = 'full',
) {
  const app = express();
  if (access) {
    app.use((_request, response, next) => {
      setCostPerAppAccess(response, access);
      next();
    });
  }
  app.use(
    createCostPerAppRouter({
      source,
      catalog: catalogServiceMock({ entities }),
      httpAuth: mockServices.httpAuth.mock({
        credentials: jest.fn().mockResolvedValue(mockCredentials.user()),
      }),
      missingSettings: [],
    }),
  );
  return app;
}

const APP_A = '/v1/cost-per-app/entity/default/component/app-a';

const fixtureSource: CostPerAppSource = {
  getBill: async () => [],
  getReport: async () => buildCostPerApp(fixtureInputs()),
};

describe('GET /v1/cost-per-app/entity/:namespace/:kind/:name', () => {
  it('returns the cost lines, database plus files, and total of one app', async () => {
    const response = await request(appWith(fixtureSource)).get(
      `${APP_A}?month=2026-11`,
    );

    expect(response.status).toBe(200);
    expect(response.body.app).toBe('app-a');
    expect(response.body.month).toBe('2026-11');
    expect(response.body.currency).toBe('USD');
    expect(response.body.lines).toEqual([
      {
        key: 'clusterDirect',
        label: 'Cluster direct',
        source: 'opencost',
        split: 'direct',
        status: 'ok',
        amount: 10,
      },
      {
        key: 'idle',
        label: 'Cluster idle',
        source: 'opencost',
        split: 'weight',
        status: 'ok',
        amount: 4,
      },
      {
        key: 'database',
        label: 'Database',
        source: 'aws-bill',
        split: 'usage',
        status: 'ok',
        amount: 7,
      },
      {
        key: 'files',
        label: 'Files',
        source: 'aws-bill',
        split: 'usage',
        status: 'ok',
        amount: 0.5,
      },
    ]);
    expect(response.body.databaseAndFiles).toBe(7.5);
    expect(response.body.total).toBe(21.5);
    expect(response.body).not.toHaveProperty('platform');
    expect(response.body.database).toEqual({
      server: 5,
      idle: 0,
      data: 2,
      avgActiveSessions: 0.5,
      capacityShare: 0.25,
      sizeBytes: 1_000_000_000,
    });
    expect(response.body.databaseServer).toBeNull();
    expect(JSON.stringify(response.body)).not.toContain('app-b');
  });

  it('gives a caller without the cost read permission the app amounts and size, but no share or sessions of the server', async () => {
    const response = await request(
      appWith(fixtureSource, CATALOG, 'owner'),
    ).get(`${APP_A}?month=2026-11`);

    expect(response.status).toBe(200);
    expect(response.body).not.toHaveProperty('platform');
    expect(response.body.database).toEqual({
      server: 5,
      idle: 0,
      data: 2,
      sizeBytes: 1_000_000_000,
    });
    expect(JSON.stringify(response.body)).not.toMatch(
      /capacityShare|avgActiveSessions/,
    );
    expect(response.body.total).toBe(21.5);
  });

  it('answers the owner view when the gate left no decision', async () => {
    const response = await request(appWith(fixtureSource, CATALOG, null)).get(
      `${APP_A}?month=2026-11`,
    );

    expect(response.status).toBe(200);
    expect(response.body.database).not.toHaveProperty('capacityShare');
    expect(response.body.database).not.toHaveProperty('avgActiveSessions');
  });

  it('answers a null database detail and server when the server is unmeasured', async () => {
    const unmeasured: CostPerAppSource = {
      getBill: async () => [],
      getReport: async () =>
        buildCostPerApp(
          fixtureInputs({
            database: {
              instance: usd(20),
              storage: usd(4),
              server: null,
              sizeBytes: {},
              idleRule: 'platform',
            },
          }),
        ),
    };

    const response = await request(appWith(unmeasured)).get(
      `${APP_A}?month=2026-11`,
    );

    expect(response.status).toBe(200);
    expect(response.body.database).toBeNull();
    expect(response.body.databaseServer).toBeNull();
    expect(response.body.lines).toContainEqual(
      expect.objectContaining({
        key: 'database',
        status: 'unavailable',
        amount: null,
      }),
    );
  });

  it.each(['full', 'owner'] as const)(
    'answers a total without the files when they have no measurement, in the %s view',
    async access => {
      const unmeasured: CostPerAppSource = {
        getBill: async () => [],
        getReport: async () =>
          buildCostPerApp(
            fixtureInputs({
              files: {
                available: false,
                total: fixtureInputs().files.total,
                weights: {},
              },
            }),
          ),
      };

      const response = await request(appWith(unmeasured, CATALOG, access)).get(
        `${APP_A}?month=2026-11`,
      );

      expect(response.status).toBe(200);
      const files = response.body.lines.find(
        (line: { key: string }) => line.key === 'files',
      );
      expect(files).toMatchObject({ status: 'unavailable', amount: null });
      expect(response.body.databaseAndFiles).toBeNull();
      expect(response.body.total).toBe(21);
    },
  );

  it('answers 404 for an app with no cost in the month', async () => {
    const response = await request(appWith(fixtureSource)).get(
      '/v1/cost-per-app/entity/default/component/app-x?month=2026-11',
    );

    expect(response.status).toBe(404);
    expect(response.body.error).toBe(
      'no cost recorded for the app in the month',
    );
  });

  it('answers 404 for an entity the catalog does not return to the caller', async () => {
    const getReport = jest.fn();
    const response = await request(
      appWith({ getReport, getBill: jest.fn() }, []),
    ).get(`${APP_A}?month=2026-11`);

    expect(response.status).toBe(404);
    expect(response.body.error).toBe('entity not found');
    expect(getReport).not.toHaveBeenCalled();
  });

  it('reads the app from the entity name, with the segments decoded', async () => {
    const response = await request(appWith(fixtureSource)).get(
      '/v1/cost-per-app/entity/default/Component/app%2Da?month=2026-11',
    );

    expect(response.status).toBe(200);
    expect(response.body.app).toBe('app-a');
  });
});

describe('GET /v1/cost-per-app', () => {
  // app-a carries most of the database load but app-b has the larger bill, so
  // sorting by database plus files and by total disagree.
  const appAHeavyOnDatabase: CostPerAppSource = {
    getBill: async () => [],
    getReport: async () => {
      const inputs = fixtureInputs();
      return buildCostPerApp({
        ...inputs,
        database: {
          ...inputs.database,
          server: {
            ...inputs.database.server!,
            usedByApp: { 'app-a': usd(15), 'app-b': usd(5) },
            avgActiveSessions: { 'app-a': 1.5, 'app-b': 0.5 },
          },
        },
      });
    },
  };

  it.each([
    ['databaseAndFiles', ['app-a', 'app-b']],
    ['total', ['app-b', 'app-a']],
    [undefined, ['app-b', 'app-a']],
  ])('sorts the rows by %s', async (sort, expected) => {
    const response = await request(appWith(appAHeavyOnDatabase)).get(
      `/v1/cost-per-app?month=2026-11${sort ? `&sort=${sort}` : ''}`,
    );

    expect(response.status).toBe(200);
    expect(response.body.rows.map((row: { app: string }) => row.app)).toEqual(
      expected,
    );
  });

  it('lists one row per app, sorted by database plus files, with the platform and not assigned', async () => {
    const response = await request(appWith(fixtureSource)).get(
      '/v1/cost-per-app?month=2026-11&sort=databaseAndFiles',
    );

    expect(response.status).toBe(200);
    expect(response.body.bill).toBe(100);
    expect(response.body.rows.map((row: { app: string }) => row.app)).toEqual([
      'app-b',
      'app-a',
    ]);
    expect(response.body.rows[0]).toEqual({
      app: 'app-b',
      amounts: {
        clusterDirect: { status: 'ok', amount: 30 },
        idle: { status: 'ok', amount: 12 },
        database: { status: 'ok', amount: 17 },
        files: { status: 'ok', amount: 1.5 },
      },
      database: {
        server: 15,
        idle: 0,
        data: 2,
        avgActiveSessions: 1.5,
        capacityShare: 0.75,
        sizeBytes: 1_000_000_000,
      },
      databaseAndFiles: 18.5,
      total: 60.5,
    });
    expect(
      response.body.columns.map((column: { key: string }) => column.key),
    ).toEqual(['clusterDirect', 'idle', 'database', 'files']);
    expect(response.body.platform).toEqual({
      services: { status: 'ok', amount: 8 },
      sharedAws: { status: 'ok', amount: 6 },
      total: 14,
    });
    expect(response.body.unassigned).toEqual({
      amounts: {
        clusterDirect: { status: 'unavailable', amount: null },
        idle: { status: 'unavailable', amount: null },
        database: { status: 'ok', amount: 0 },
        files: { status: 'ok', amount: 0 },
      },
      databaseAndFiles: 0,
      total: 4,
    });
    expect(response.body.cluster).toEqual({
      machines: 50,
      controlPlane: 10,
      usage: {
        apps: 0.4,
        platform: 0.1,
        other: 0,
        idle: 0.5,
        platformNamespaces: [{ namespace: 'observability', share: 0.1 }],
      },
    });
    expect(response.body.databaseServer).toMatchObject({
      usedByApps: 20,
      unused: 0,
      idleRule: 'platform',
    });

    const rowTotals = response.body.rows.reduce(
      (sum: number, row: { total: number }) => sum + row.total,
      0,
    );
    expect(
      rowTotals + response.body.platform.total + response.body.unassigned.total,
    ).toBe(response.body.bill);
  });
});

describe('GET /v1/cost-per-app/bill', () => {
  const BILL = '/v1/cost-per-app/bill';

  it('lists the cost of each service by day, in dollars, for the days asked', async () => {
    const getBill = jest.fn().mockResolvedValue([
      {
        date: '2026-11-01',
        services: [
          { service: 'Amazon Relational Database Service', amount: usd(2.5) },
          { service: 'Tax', amount: usd(12) },
        ],
      },
      { date: '2026-11-02', services: [] },
    ]);

    const response = await request(appWith({ ...fixtureSource, getBill })).get(
      `${BILL}?from=2026-11-01&to=2026-12-01`,
    );

    expect(response.status).toBe(200);
    expect(getBill).toHaveBeenCalledWith({
      from: '2026-11-01',
      to: '2026-12-01',
    });
    expect(response.body).toEqual({
      from: '2026-11-01',
      to: '2026-12-01',
      currency: 'USD',
      days: [
        {
          date: '2026-11-01',
          services: { 'Amazon Relational Database Service': 2.5, Tax: 12 },
        },
        { date: '2026-11-02', services: {} },
      ],
    });
  });

  it.each([
    ['no days', ''],
    ['a month', '?from=2026-11&to=2026-12'],
    ['a day that does not exist', '?from=2026-02-31&to=2026-03-05'],
    ['no end', '?from=2026-11-01'],
    ['an end equal to the start', '?from=2026-11-01&to=2026-11-01'],
    ['an end before the start', '?from=2026-11-02&to=2026-11-01'],
    ['more than 366 days', '?from=2025-01-01&to=2026-11-01'],
  ])('answers 400, without reading the bill, for %s', async (_case, query) => {
    const getBill = jest.fn();

    const response = await request(appWith({ ...fixtureSource, getBill })).get(
      `${BILL}${query}`,
    );

    expect(response.status).toBe(400);
    expect(getBill).not.toHaveBeenCalled();
  });

  it('answers 502 with the source when the bill cannot be read', async () => {
    const getBill = async () => {
      throw new CostSourceError('aws-bill', 'Cost Explorer unavailable');
    };

    const response = await request(appWith({ ...fixtureSource, getBill })).get(
      `${BILL}?from=2026-11-01&to=2026-12-01`,
    );

    expect(response.status).toBe(502);
    expect(response.body.source).toBe('aws-bill');
  });
});

describe.each([
  ['the owner route', APP_A],
  ['the admin route', '/v1/cost-per-app'],
])('%s', (_name, path) => {
  it('answers 502 with the failing source when a cost source is down', async () => {
    const failing: CostPerAppSource = {
      getBill: async () => [],
      getReport: async () => {
        throw new CostSourceError('aws-bill', 'Cost Explorer unavailable');
      },
    };

    const response = await request(appWith(failing)).get(
      `${path}?month=2026-11`,
    );

    expect(response.status).toBe(502);
    expect(response.body).toEqual({
      error: 'cost source unavailable',
      source: 'aws-bill',
    });
  });

  it('answers 400 for a month that is not AAAA-MM', async () => {
    const response = await request(appWith(fixtureSource)).get(
      `${path}?month=2026-13`,
    );

    expect(response.status).toBe(400);
  });

  it('answers 400 for an unknown sort', async () => {
    const response = await request(appWith(fixtureSource)).get(
      '/v1/cost-per-app?month=2026-11&sort=owner',
    );

    expect(response.status).toBe(400);
  });
});

describe('ownerRouteEntityRef', () => {
  it('reads the entity of an owner route path below /v1, decoded', () => {
    expect(
      ownerRouteEntityRef('/cost-per-app/entity/default/component/app%20a'),
    ).toEqual({ namespace: 'default', kind: 'component', name: 'app a' });
    expect(
      ownerRouteEntityRef('/Cost-Per-App/entity/default/component/app-a/'),
    ).toEqual({ namespace: 'default', kind: 'component', name: 'app-a' });
  });

  it('ignores every other path', () => {
    expect(ownerRouteEntityRef('/cost-per-app')).toBeUndefined();
    expect(ownerRouteEntityRef('/cost-per-app/app-a')).toBeUndefined();
    expect(
      ownerRouteEntityRef('/entity/default/component/app-a/R2%2FP30D'),
    ).toBeUndefined();
    expect(
      ownerRouteEntityRef('/cost-per-app/entity/default/component/a/extra'),
    ).toBeUndefined();
    expect(
      ownerRouteEntityRef('/cost-per-app/entity/default/component/%E0%A4%A'),
    ).toBeUndefined();
  });
});

describe('cost per app answers the coverage, and null for an unknown total', () => {
  const partlyMeasured: CostPerAppSource = {
    getBill: async () => [],
    getReport: async () =>
      buildCostPerApp({
        ...fixtureInputs(),
        coverage: {
          periodDays: 30,
          clusterDays: 20,
          databaseDays: 18,
          databaseLoadHours: 400,
          filesDays: 15,
        },
      }),
  };
  const withoutCluster: CostPerAppSource = {
    getBill: async () => [],
    getReport: async () =>
      buildCostPerApp(
        fixtureInputs({
          clusterAvailable: false,
          clusterDirect: {},
          clusterWithIdle: {},
        }),
      ),
  };

  it('says how many days of the period each measured source covers, in the table and in the owner answer', async () => {
    const table = await request(appWith(partlyMeasured)).get(
      '/v1/cost-per-app?month=2026-11',
    );
    const owner = await request(appWith(partlyMeasured, CATALOG, 'owner')).get(
      `${APP_A}?month=2026-11`,
    );

    const coverage = {
      periodDays: 30,
      clusterDays: 20,
      databaseDays: 18,
      databaseLoadHours: 400,
      filesDays: 15,
    };
    expect(table.body.coverage).toEqual(coverage);
    expect(owner.body.coverage).toEqual(coverage);
  });

  it('answers null, not zero, for an app total and the not assigned total when they are unknown', async () => {
    const owner = await request(appWith(withoutCluster, CATALOG, 'owner')).get(
      `${APP_A}?month=2026-11`,
    );
    const table = await request(appWith(withoutCluster)).get(
      '/v1/cost-per-app?month=2026-11',
    );

    expect(owner.body).toMatchObject({ total: null, databaseAndFiles: 7.5 });
    expect(table.body.rows.map((row: { total: unknown }) => row.total)).toEqual(
      [null, null],
    );
    expect(table.body.unassigned.total).toBeNull();
    expect(table.body.platform).toEqual({
      services: { status: 'unavailable', amount: null },
      sharedAws: { status: 'ok', amount: 6 },
      total: null,
    });
  });

  it('keeps the cluster cost and usage out of the owner answer', async () => {
    const owner = await request(appWith(partlyMeasured, CATALOG, 'owner')).get(
      `${APP_A}?month=2026-11`,
    );

    expect(owner.status).toBe(200);
    expect(owner.body).not.toHaveProperty('cluster');
  });

  it('keeps the server share out of the top level and the database detail of the owner answer', async () => {
    const owner = await request(appWith(fixtureSource, CATALOG, 'owner')).get(
      `${APP_A}?month=2026-11`,
    );

    expect(owner.body).not.toHaveProperty('capacityShare');
    expect(owner.body.database).not.toHaveProperty('capacityShare');
  });
});
