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
    }),
  );
  return app;
}

const APP_A = '/v1/cost-per-app/entity/default/component/app-a';

const fixtureSource: CostPerAppSource = {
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
    expect(
      Object.fromEntries(
        response.body.lines.map((line: { key: string; amount: number }) => [
          line.key,
          line.amount,
        ]),
      ),
    ).toEqual({
      clusterDirect: 10,
      idle: 4,
      platformServices: 2,
      database: 7,
      files: 0.5,
      sharedAws: 1.5,
    });
    expect(response.body.databaseAndFiles).toBe(7.5);
    expect(response.body.total).toBe(25);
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

  it.each<[string, CostPerAppAccess | null]>([
    ['a caller without the cost read permission', 'owner'],
    ['a request the gate left without a decision', null],
  ])(
    'gives %s the app amounts and size, but no share or sessions of the server',
    async (_name, access) => {
      const response = await request(
        appWith(fixtureSource, CATALOG, access),
      ).get(`${APP_A}?month=2026-11`);

      expect(response.status).toBe(200);
      expect(response.body.database).toEqual({
        server: 5,
        idle: 0,
        data: 2,
        sizeBytes: 1_000_000_000,
      });
      expect(response.body.total).toBe(25);
      expect(JSON.stringify(response.body)).not.toMatch(
        /capacityShare|avgActiveSessions/,
      );
    },
  );

  it('answers null totals when a line has no measurement', async () => {
    const files = fixtureInputs().files;
    const unmeasured: CostPerAppSource = {
      getReport: async () =>
        buildCostPerApp(
          fixtureInputs({ files: { ...files, available: false, weights: {} } }),
        ),
    };

    const response = await request(appWith(unmeasured)).get(
      `${APP_A}?month=2026-11`,
    );

    expect(response.status).toBe(200);
    expect(
      response.body.lines.find((line: { key: string }) => line.key === 'files'),
    ).toMatchObject({ status: 'unavailable', amount: null });
    expect(response.body.databaseAndFiles).toBeNull();
    expect(response.body.total).toBeNull();
  });

  it('answers 404 for an app with no cost in the month', async () => {
    const response = await request(appWith(fixtureSource)).get(
      '/v1/cost-per-app/entity/default/component/app-x?month=2026-11',
    );

    expect(response.status).toBe(404);
    expect(response.body.error).toBe('app sem custo registrado no mês');
  });

  it('answers 404 for an entity the catalog does not return to the caller', async () => {
    const getReport = jest.fn();
    const response = await request(appWith({ getReport }, [])).get(
      `${APP_A}?month=2026-11`,
    );

    expect(response.status).toBe(404);
    expect(response.body.error).toBe('entidade não encontrada');
    expect(getReport).not.toHaveBeenCalled();
  });
});

describe('GET /v1/cost-per-app', () => {
  // app-a carries most of the database load but app-b has the larger bill, so
  // sorting by database plus files and by total disagree.
  const appAHeavyOnDatabase: CostPerAppSource = {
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

  it('answers 400 for an unknown sort', async () => {
    const response = await request(appWith(fixtureSource)).get(
      '/v1/cost-per-app?month=2026-11&sort=owner',
    );

    expect(response.status).toBe(400);
  });

  it('lists one row per app, with its database detail and not assigned', async () => {
    const response = await request(appWith(fixtureSource)).get(
      '/v1/cost-per-app?month=2026-11&sort=databaseAndFiles',
    );

    expect(response.status).toBe(200);
    expect(response.body.bill).toBe(100);
    expect(response.body.rows.map((row: { app: string }) => row.app)).toEqual([
      'app-b',
      'app-a',
    ]);
    expect(response.body.rows[0]).toMatchObject({
      app: 'app-b',
      database: {
        server: 15,
        idle: 0,
        data: 2,
        avgActiveSessions: 1.5,
        capacityShare: 0.75,
        sizeBytes: 1_000_000_000,
      },
      databaseAndFiles: 18.5,
      total: 71,
    });
    expect(response.body.unassigned.total).toBe(4);
    expect(response.body.databaseServer).toMatchObject({
      usedByApps: 20,
      unused: 0,
      idleRule: 'platform',
    });

    const rowTotals = response.body.rows.reduce(
      (sum: number, row: { total: number }) => sum + row.total,
      0,
    );
    expect(rowTotals + response.body.unassigned.total).toBe(response.body.bill);
  });
});

describe.each([
  ['the owner route', APP_A],
  ['the admin route', '/v1/cost-per-app'],
])('%s', (_name, path) => {
  it('answers 502 with the failing source when a cost source is down', async () => {
    const failing: CostPerAppSource = {
      getReport: async () => {
        throw new CostSourceError('aws-bill', 'Cost Explorer indisponível');
      },
    };

    const response = await request(appWith(failing)).get(
      `${path}?month=2026-11`,
    );

    expect(response.status).toBe(502);
    expect(response.body).toEqual({
      error: 'fonte de custo indisponível',
      source: 'aws-bill',
    });
  });

  it('answers 400 for a month that is not AAAA-MM', async () => {
    const response = await request(appWith(fixtureSource)).get(
      `${path}?month=2026-13`,
    );

    expect(response.status).toBe(400);
  });
});

describe('ownerRouteEntityRef', () => {
  it('reads the entity of an owner route path below /v1, and ignores every other path', () => {
    expect(
      ownerRouteEntityRef('/cost-per-app/entity/default/component/app%20a'),
    ).toEqual({ namespace: 'default', kind: 'component', name: 'app a' });
    expect(ownerRouteEntityRef('/cost-per-app')).toBeUndefined();
    expect(
      ownerRouteEntityRef('/cost-per-app/entity/default/component/%E0%A4%A'),
    ).toBeUndefined();
  });
});
