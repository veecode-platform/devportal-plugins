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
import { buildCostPerApp } from './costPerApp';
import { fixtureInputs, usd } from './fixtures';
import {
  createCostPerAppRouter,
  CostPerAppSource,
  CostSourceError,
} from './router';

function appWith(source: CostPerAppSource) {
  const app = express();
  app.use(createCostPerAppRouter({ source }));
  return app;
}

const fixtureSource: CostPerAppSource = {
  getReport: async () => buildCostPerApp(fixtureInputs()),
};

describe('GET /v1/cost-per-app/:app', () => {
  it('returns the cost lines, database plus files, and total of one app', async () => {
    const response = await request(appWith(fixtureSource)).get(
      '/v1/cost-per-app/app-a?month=2026-11',
    );

    expect(response.status).toBe(200);
    expect(response.body.app).toBe('app-a');
    expect(response.body.month).toBe('2026-11');
    expect(response.body.currency).toBe('USD');
    expect(response.body.lines).toEqual([
      {
        key: 'clusterDirect',
        label: 'Cluster direto',
        source: 'opencost',
        split: 'direct',
        status: 'ok',
        amount: 10,
      },
      {
        key: 'idle',
        label: 'Ociosidade do cluster',
        source: 'opencost',
        split: 'weight',
        status: 'ok',
        amount: 4,
      },
      {
        key: 'platformServices',
        label: 'Serviços da plataforma no cluster',
        source: 'opencost',
        split: 'weight',
        status: 'ok',
        amount: 2,
      },
      {
        key: 'database',
        label: 'Banco',
        source: 'aws-bill',
        split: 'usage',
        status: 'ok',
        amount: 7,
      },
      {
        key: 'files',
        label: 'Arquivos',
        source: 'aws-bill',
        split: 'usage',
        status: 'ok',
        amount: 0.5,
      },
      {
        key: 'sharedAws',
        label: 'Resto compartilhado da AWS',
        source: 'aws-bill',
        split: 'weight',
        status: 'ok',
        amount: 1.5,
      },
    ]);
    expect(response.body.databaseAndFiles).toBe(7.5);
    expect(response.body.total).toBe(25);
  });

  it('shows the database detail of the app, with no idle share under the platform rule', async () => {
    const response = await request(appWith(fixtureSource)).get(
      '/v1/cost-per-app/app-a?month=2026-11',
    );

    expect(response.body.database).toEqual({
      server: 5,
      idle: 0,
      data: 2,
      avgActiveSessions: 0.5,
      capacityShare: 0.25,
      sizeBytes: 1_000_000_000,
    });
  });

  it('returns databaseServer as null in the owner response, so no server total reaches an owner', async () => {
    const response = await request(appWith(fixtureSource)).get(
      '/v1/cost-per-app/app-a?month=2026-11',
    );

    expect(response.status).toBe(200);
    expect(response.body.databaseServer).toBeNull();
  });

  it('does not name or price the other apps in the owner response', async () => {
    const response = await request(appWith(fixtureSource)).get(
      '/v1/cost-per-app/app-a?month=2026-11',
    );

    expect(JSON.stringify(response.body)).not.toContain('app-b');
  });

  it('answers a null database detail and server when the server is unmeasured', async () => {
    const unmeasured: CostPerAppSource = {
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
      '/v1/cost-per-app/app-a?month=2026-11',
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

  it('answers null totals when a line has no measurement', async () => {
    const unmeasured: CostPerAppSource = {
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

    const response = await request(appWith(unmeasured)).get(
      '/v1/cost-per-app/app-a?month=2026-11',
    );

    expect(response.status).toBe(200);
    const files = response.body.lines.find(
      (line: { key: string }) => line.key === 'files',
    );
    expect(files).toMatchObject({ status: 'unavailable', amount: null });
    expect(response.body.databaseAndFiles).toBeNull();
    expect(response.body.total).toBeNull();
  });

  it('answers 404 for an app with no cost in the month', async () => {
    const response = await request(appWith(fixtureSource)).get(
      '/v1/cost-per-app/app-x?month=2026-11',
    );

    expect(response.status).toBe(404);
  });

  it('answers 400 for a month that is not AAAA-MM', async () => {
    const response = await request(appWith(fixtureSource)).get(
      '/v1/cost-per-app/app-a?month=2026-13',
    );

    expect(response.status).toBe(400);
  });
});

describe('GET /v1/cost-per-app', () => {
  it('lists one row per app, sorted by database plus files, with not assigned', async () => {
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
        platformServices: { status: 'ok', amount: 6 },
        database: { status: 'ok', amount: 17 },
        files: { status: 'ok', amount: 1.5 },
        sharedAws: { status: 'ok', amount: 4.5 },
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
      total: 71,
    });
    expect(response.body.unassigned).toEqual({
      amounts: {
        clusterDirect: { status: 'unavailable', amount: null },
        idle: { status: 'unavailable', amount: null },
        platformServices: { status: 'unavailable', amount: null },
        database: { status: 'ok', amount: 0 },
        files: { status: 'ok', amount: 0 },
        sharedAws: { status: 'ok', amount: 0 },
      },
      databaseAndFiles: 0,
      total: 4,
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
    expect(rowTotals + response.body.unassigned.total).toBe(response.body.bill);
  });

  it('answers 400 for an unknown sort', async () => {
    const response = await request(appWith(fixtureSource)).get(
      '/v1/cost-per-app?month=2026-11&sort=owner',
    );

    expect(response.status).toBe(400);
  });

  it('answers 502 with the failing source when a cost source is down', async () => {
    const failing: CostPerAppSource = {
      getReport: async () => {
        throw new CostSourceError('aws-bill', 'Cost Explorer indisponível');
      },
    };

    const response = await request(appWith(failing)).get(
      '/v1/cost-per-app?month=2026-11',
    );

    expect(response.status).toBe(502);
    expect(response.body).toEqual({
      error: 'fonte de custo indisponível',
      source: 'aws-bill',
    });
  });
});
