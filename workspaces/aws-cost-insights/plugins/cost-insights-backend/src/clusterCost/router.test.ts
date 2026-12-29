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
import { CostPerAppAccess, setCostPerAppAccess } from '../costPerApp/router';
import {
  clusterEntityRouteRef,
  createClusterCostRouter,
  OPENCOST_NOT_CONFIGURED,
} from './router';
import { ClusterCostSource } from './source';

const SELECTOR = 'backstage.io/kubernetes-label-selector';
const NAMESPACE = 'backstage.io/kubernetes-namespace';
const ID = 'backstage.io/kubernetes-id';

const OPENCOST = 'http://opencost.example';
const ROWS = {
  'app-a': {
    name: 'app-a',
    cpuCost: 3,
    ramCost: 1,
    totalCost: 4,
    totalEfficiency: 0.5,
  },
  'app-b': {
    name: 'app-b',
    cpuCost: 4,
    ramCost: 2,
    totalCost: 6,
    cpuEfficiency: 0.25,
  },
  'sample-app': { name: 'sample-app', cpuCost: 1, ramCost: 1, totalCost: 2 },
};

function entity(
  kind: string,
  name: string,
  annotations: Record<string, string> = {},
): Entity {
  return {
    apiVersion: 'backstage.io/v1alpha1',
    kind,
    metadata: { name, namespace: 'default', annotations },
  };
}

const CATALOG: Entity[] = [
  entity('System', 'app-a'),
  entity('Component', 'sample-app', {
    [SELECTOR]: 'app.kubernetes.io/part-of=sample-app',
  }),
  // An annotation pointed at another app's namespace.
  entity('Component', 'pointed', { [NAMESPACE]: 'app-b' }),
  entity('System', 'empty-id', { [ID]: '' }),
  entity('Component', 'plain'),
];

function answer(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

// The OpenCost answer for every request, and the fetch that asked for it.
function openCost(rows: Record<string, unknown> = ROWS) {
  return jest.fn(async (_url: string, _init: { signal: AbortSignal }) =>
    answer(200, { data: [rows] }),
  );
}

function sourceWith(
  fetcher: jest.Mock | undefined,
  extra: Partial<ConstructorParameters<typeof ClusterCostSource>[0]> = {},
): ClusterCostSource {
  return new ClusterCostSource({
    baseUrl: OPENCOST,
    cacheTtlMs: 1000,
    cacheReadTimeoutMs: 100,
    fetcher,
    ...extra,
  });
}

// The access stands in for the /v1 gate's decision.
function appWith(options: {
  access: CostPerAppAccess;
  source: ClusterCostSource;
  entities?: Entity[];
}) {
  const app = express();
  app.use((_request, response, next) => {
    setCostPerAppAccess(response, options.access);
    next();
  });
  app.use(
    createClusterCostRouter({
      source: options.source,
      catalog: catalogServiceMock({ entities: options.entities ?? CATALOG }),
      httpAuth: mockServices.httpAuth.mock({
        credentials: jest.fn().mockResolvedValue(mockCredentials.user()),
      }),
    }),
  );
  return app;
}

describe('GET /v1/cluster-cost/yesterday', () => {
  it('returns the spend and the efficiency of yesterday to a caller with the permission', async () => {
    const fetcher = openCost();

    const response = await request(
      appWith({ access: 'full', source: sourceWith(fetcher) }),
    ).get('/v1/cluster-cost/yesterday');

    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      window: 'yesterday',
      spend: 12,
      efficiency: 0.375,
    });
    expect(fetcher.mock.calls[0][0]).toBe(
      `${OPENCOST}/allocation/compute?window=yesterday&aggregate=namespace`,
    );
  });

  it('refuses an owner without the cost read permission, and asks OpenCost nothing', async () => {
    const fetcher = openCost();

    const response = await request(
      appWith({ access: 'owner', source: sourceWith(fetcher) }),
    ).get('/v1/cluster-cost/yesterday');

    expect(response.status).toBe(403);
    expect(fetcher).not.toHaveBeenCalled();
  });

  it('never passes a query string of the caller to OpenCost', async () => {
    const fetcher = openCost();

    await request(appWith({ access: 'full', source: sourceWith(fetcher) })).get(
      '/v1/cluster-cost/yesterday?window=30d&aggregate=pod&accumulate=true',
    );

    expect(fetcher.mock.calls[0][0]).toBe(
      `${OPENCOST}/allocation/compute?window=yesterday&aggregate=namespace`,
    );
  });

  it('answers null figures, not zero, when OpenCost has no rows for yesterday', async () => {
    const response = await request(
      appWith({ access: 'full', source: sourceWith(openCost({})) }),
    ).get('/v1/cluster-cost/yesterday');

    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      window: 'yesterday',
      spend: null,
      efficiency: null,
    });
  });

  it('answers 503 with the not-configured code when no OpenCost address is set', async () => {
    const fetcher = openCost();

    const response = await request(
      appWith({
        access: 'full',
        source: sourceWith(fetcher, { baseUrl: undefined }),
      }),
    ).get('/v1/cluster-cost/yesterday');

    expect(response.status).toBe(503);
    expect(response.body.code).toBe(OPENCOST_NOT_CONFIGURED);
    expect(fetcher).not.toHaveBeenCalled();
  });

  it('answers 502 and names the source when OpenCost is down', async () => {
    const down = jest.fn(async () => {
      throw new Error('connect ECONNREFUSED');
    });

    const response = await request(
      appWith({ access: 'full', source: sourceWith(down) }),
    ).get('/v1/cluster-cost/yesterday');

    expect(response.status).toBe(502);
    expect(response.body).toEqual({
      error: 'cost source is unavailable',
      source: 'opencost',
    });
  });

  it('answers 502 when OpenCost answers an error status', async () => {
    const failing = jest.fn(async () => answer(503, {}));

    const response = await request(
      appWith({ access: 'full', source: sourceWith(failing) }),
    ).get('/v1/cluster-cost/yesterday');

    expect(response.status).toBe(502);
  });

  it('answers 502 when OpenCost does not answer in time', async () => {
    const silent = jest.fn(
      (_url: string, init: { signal: AbortSignal }) =>
        new Promise<Response>((_resolve, reject) => {
          init.signal.addEventListener('abort', () =>
            reject(new Error('aborted')),
          );
        }),
    );

    const response = await request(
      appWith({
        access: 'full',
        source: sourceWith(silent, { timeoutMs: 20 }),
      }),
    ).get('/v1/cluster-cost/yesterday');

    expect(response.status).toBe(502);
  });
});

describe('GET /v1/cluster-cost/entity/:namespace/:kind/:name', () => {
  it('reads the label row of a single equality selector for a caller with the permission', async () => {
    const fetcher = openCost();

    const response = await request(
      appWith({ access: 'full', source: sourceWith(fetcher) }),
    ).get('/v1/cluster-cost/entity/default/component/sample-app');

    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      window: '7d',
      allocation: {
        name: 'sample-app',
        cpuCost: 1,
        ramCost: 1,
        totalCost: 2,
        efficiency: null,
      },
    });
    expect(fetcher.mock.calls[0][0]).toBe(
      `${OPENCOST}/allocation/compute?window=7d&aggregate=label%3Aapp.kubernetes.io%2Fpart-of&accumulate=true`,
    );
  });

  it('lets a caller with the permission read a row an annotation points at', async () => {
    const response = await request(
      appWith({ access: 'full', source: sourceWith(openCost()) }),
    ).get('/v1/cluster-cost/entity/default/component/pointed');

    expect(response.status).toBe(200);
    expect(response.body.allocation.name).toBe('app-b');
  });

  it('reads only the owner’s own row, named after the app, when the owner has no cost annotation', async () => {
    const fetcher = openCost();

    const response = await request(
      appWith({ access: 'owner', source: sourceWith(fetcher) }),
    ).get('/v1/cluster-cost/entity/default/system/app-a');

    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      window: '7d',
      allocation: expect.objectContaining({ name: 'app-a', totalCost: 4 }),
    });
    expect(JSON.stringify(response.body)).not.toContain('app-b');
    expect(fetcher.mock.calls[0][0]).toBe(
      `${OPENCOST}/allocation/compute?window=7d&aggregate=namespace&accumulate=true`,
    );
  });

  it.each([
    ['a namespace annotation pointed at another app', 'pointed', 'component'],
    ['a selector annotation', 'sample-app', 'component'],
    ['an empty id annotation', 'empty-id', 'system'],
  ])(
    'refuses an owner whose entity has %s, and asks OpenCost nothing',
    async (_case, name, kind) => {
      const fetcher = openCost();

      const response = await request(
        appWith({ access: 'owner', source: sourceWith(fetcher) }),
      ).get(`/v1/cluster-cost/entity/default/${kind}/${name}`);

      expect(response.status).toBe(403);
      expect(fetcher).not.toHaveBeenCalled();
    },
  );

  it('answers no allocation when OpenCost has no row for the entity', async () => {
    const response = await request(
      appWith({ access: 'full', source: sourceWith(openCost()) }),
    ).get('/v1/cluster-cost/entity/default/component/plain');

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ window: '7d', allocation: null });
  });

  it('answers 404 for an entity the caller cannot read in the catalog', async () => {
    const fetcher = openCost();

    const response = await request(
      appWith({ access: 'full', source: sourceWith(fetcher) }),
    ).get('/v1/cluster-cost/entity/default/component/missing');

    expect(response.status).toBe(404);
    expect(fetcher).not.toHaveBeenCalled();
  });

  it('answers 503 with the not-configured code when no OpenCost address is set', async () => {
    const response = await request(
      appWith({
        access: 'full',
        source: sourceWith(openCost(), { baseUrl: undefined }),
      }),
    ).get('/v1/cluster-cost/entity/default/component/sample-app');

    expect(response.status).toBe(503);
    expect(response.body.code).toBe(OPENCOST_NOT_CONFIGURED);
  });

  it('answers 502 when OpenCost is down', async () => {
    const down = jest.fn(async () => {
      throw new Error('connect ECONNREFUSED');
    });

    const response = await request(
      appWith({ access: 'full', source: sourceWith(down) }),
    ).get('/v1/cluster-cost/entity/default/component/sample-app');

    expect(response.status).toBe(502);
    expect(response.body.source).toBe('opencost');
  });

  it.each([
    [
      'a name with a space',
      '/v1/cluster-cost/entity/default/component/bad%20name',
    ],
    [
      'an encoded slash in the name',
      '/v1/cluster-cost/entity/default/component/a%2Fb',
    ],
    [
      'a name longer than the catalog accepts',
      `/v1/cluster-cost/entity/default/component/${'a'.repeat(64)}`,
    ],
    [
      'a name that starts with a dash',
      '/v1/cluster-cost/entity/default/component/-app',
    ],
  ])('answers 400 to %s, and asks OpenCost nothing', async (_case, path) => {
    const fetcher = openCost();

    const response = await request(
      appWith({ access: 'full', source: sourceWith(fetcher) }),
    ).get(path);

    expect(response.status).toBe(400);
    expect(fetcher).not.toHaveBeenCalled();
  });
});

describe('clusterEntityRouteRef', () => {
  it('reads the entity of a cluster entity path below the mount', () => {
    expect(
      clusterEntityRouteRef('/cluster-cost/entity/default/Component/app-a/'),
    ).toEqual({ namespace: 'default', kind: 'Component', name: 'app-a' });
  });

  it('decodes the names and refuses those the catalog would not accept', () => {
    expect(
      clusterEntityRouteRef('/cluster-cost/entity/default/component/a%20b'),
    ).toBeUndefined();
    expect(
      clusterEntityRouteRef('/cluster-cost/entity/default/component/a%2Fb'),
    ).toBeUndefined();
    expect(
      clusterEntityRouteRef('/cluster-cost/entity/default/component/%E0%A4%A'),
    ).toBeUndefined();
  });

  it('is undefined for any other path', () => {
    expect(clusterEntityRouteRef('/cluster-cost/yesterday')).toBeUndefined();
    expect(
      clusterEntityRouteRef('/cluster-cost/entity/default/component'),
    ).toBeUndefined();
    expect(
      clusterEntityRouteRef('/cost-per-app/entity/default/component/app-a'),
    ).toBeUndefined();
  });
});
