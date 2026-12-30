/**
 * Copyright Amazon.com, Inc. or its affiliates. All Rights Reserved.
 * Licensed under the Apache License, Version 2.0 (the "License").
 * You may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *   http://www.apache.org/licenses/LICENSE-2.0
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

import express from 'express';
import request from 'supertest';
import { ConfigReader } from '@backstage/config';
import { mockCredentials, mockServices } from '@backstage/backend-test-utils';
import { AuthorizeResult } from '@backstage/plugin-permission-common';
import {
  BackstageCredentials,
  CacheService,
  PermissionsService,
  UserInfoService,
} from '@backstage/backend-plugin-api';
import { Entity, RELATION_OWNED_BY } from '@backstage/catalog-model';
import { catalogServiceMock } from '@backstage/plugin-catalog-node/testUtils';
import { createRouter } from './router';
import { CostInsightsAwsService } from './types';
import { readCostInsightsAwsConfig } from '../config';
import { buildCostPerApp } from '../costPerApp/costPerApp';
import { fixtureInputs } from '../costPerApp/fixtures';
import { CostPerAppSource } from '../costPerApp/router';

const mockCostInsightsAwsService: jest.Mocked<CostInsightsAwsService> = {
  getCatalogEntityRangeCost: jest.fn(),
  getCatalogEntityDailyCost: jest.fn(),
  listProjects: jest.fn(),
  getProjectDailyCost: jest.fn(),
  getOrgDailyCost: jest.fn(),
};

// A CacheService whose `get` always resolves to a stored response, used to
// prove that a cache hit cannot bypass the permission gate above it. The
// underlying `get` mock is returned alongside so a test can assert it was
// never even called.
function buildPrimedCache(body: unknown): {
  cache: CacheService;
  get: jest.Mock;
} {
  const get = jest.fn().mockResolvedValue(JSON.stringify(body));
  const primed: Partial<CacheService> = {
    get,
    set: jest.fn().mockResolvedValue(undefined),
    delete: jest.fn().mockResolvedValue(undefined),
  };

  const cache = mockServices.cache.mock({
    withOptions: jest.fn().mockReturnValue(primed),
  });

  return { cache, get };
}

// The app-a System belongs to the team-a group; the mock caller is
// user:default/mock. team-a also owns an API and a System elsewhere with the
// same name, and team-b owns a Component with it.
function ownedBy(kind: string, namespace: string, owner: string): Entity {
  return {
    apiVersion: 'backstage.io/v1alpha1',
    kind,
    metadata: { name: 'app-a', namespace },
    relations: [{ type: RELATION_OWNED_BY, targetRef: owner }],
  };
}

const CATALOG: Entity[] = [
  ownedBy('System', 'default', 'group:default/team-a'),
  ownedBy('API', 'default', 'group:default/team-a'),
  ownedBy('System', 'other-ns', 'group:default/team-a'),
  ownedBy('Component', 'default', 'group:default/team-b'),
];

const OWNER_ROUTE = '/v1/cost-per-app/entity/default/system/app-a';

// The caller's ownership claims: in team-a, the owner of app-a, or not.
const OWNER = mockServices.userInfo({
  ownershipEntityRefs: ['user:default/mock', 'group:default/team-a'],
});
const NOT_OWNER = mockServices.userInfo({
  ownershipEntityRefs: ['user:default/mock', 'group:default/team-b'],
});

async function buildApp(options: {
  permissions: PermissionsService;
  cacheEnable?: boolean;
  costPerApp?: CostPerAppSource;
  cache?: CacheService;
  userInfo?: UserInfoService;
  credentials?: BackstageCredentials;
  opencostBaseUrl?: string;
  appEntity?: { kind?: string; namespace?: string };
}): Promise<express.Express> {
  const config = readCostInsightsAwsConfig(
    new ConfigReader({
      aws: {
        costInsights: {
          cache: { enable: options.cacheEnable ?? false },
          ...(options.appEntity ? { appEntity: options.appEntity } : {}),
          ...(options.opencostBaseUrl
            ? { opencost: { baseUrl: options.opencostBaseUrl } }
            : {}),
        },
      },
    }),
  );

  const router = await createRouter({
    logger: mockServices.logger.mock(),
    costInsightsAwsService: mockCostInsightsAwsService,
    httpAuth: mockServices.httpAuth.mock({
      credentials: jest
        .fn()
        .mockResolvedValue(options.credentials ?? mockCredentials.user()),
    }),
    cache: options.cache ?? mockServices.cache.mock(),
    config,
    rootConfig: new ConfigReader({}),
    permissions: options.permissions,
    catalog: catalogServiceMock({ entities: CATALOG }),
    userInfo: options.userInfo ?? NOT_OWNER,
    costPerApp: options.costPerApp,
  });

  return express().use(router);
}

describe('createRouter', () => {
  beforeEach(() => {
    jest.resetAllMocks();
  });

  describe('GET /health', () => {
    it('is not gated by permissions', async () => {
      const app = await buildApp({
        permissions: mockServices.permissions({
          result: AuthorizeResult.DENY,
        }),
      });

      const response = await request(app).get('/health');

      expect(response.status).toEqual(200);
      expect(response.body).toEqual({ status: 'ok' });
    });
  });

  describe('GET /v1/projects', () => {
    it('returns 403 when the cost-insights-aws.cost.read permission is denied', async () => {
      const app = await buildApp({
        permissions: mockServices.permissions({
          result: AuthorizeResult.DENY,
        }),
      });

      const response = await request(app).get('/v1/projects');

      expect(response.status).toEqual(403);
      expect(mockCostInsightsAwsService.listProjects).not.toHaveBeenCalled();
    });

    it('returns 200 when the cost-insights-aws.cost.read permission is allowed', async () => {
      mockCostInsightsAwsService.listProjects.mockResolvedValue([
        { id: '111111111111', name: 'dev' },
      ]);

      const app = await buildApp({
        permissions: mockServices.permissions({
          result: AuthorizeResult.ALLOW,
        }),
      });

      const response = await request(app).get('/v1/projects');

      expect(response.status).toEqual(200);
      expect(response.body).toEqual({
        projects: [{ id: '111111111111', name: 'dev' }],
      });
    });

    it('returns 403 for a DENY caller even when the cache already holds a response', async () => {
      // The cache is primed with a stored 200 body. If the permission check
      // ran after (or was bypassed by) the cache middleware, this request
      // would come back 200 with the cached body instead of 403.
      const { cache, get: primedGet } = buildPrimedCache({
        projects: [{ id: '111111111111', name: 'dev' }],
      });

      const app = await buildApp({
        permissions: mockServices.permissions({
          result: AuthorizeResult.DENY,
        }),
        cacheEnable: true,
        cache,
      });

      const response = await request(app).get('/v1/projects');

      expect(response.status).toEqual(403);
      expect(response.body).not.toEqual({
        projects: [{ id: '111111111111', name: 'dev' }],
      });
      // The cache middleware sits behind the permission gate, so a DENY
      // must short-circuit before the cache is ever read.
      expect(primedGet).not.toHaveBeenCalled();
    });
  });

  describe('GET /v1/org/:intervals', () => {
    it('returns 403 when the cost-insights-aws.cost.read permission is denied', async () => {
      const app = await buildApp({
        permissions: mockServices.permissions({
          result: AuthorizeResult.DENY,
        }),
      });

      const response = await request(app).get('/v1/org/R2%2FP30D%2F2024-01-31');

      expect(response.status).toEqual(403);
      expect(mockCostInsightsAwsService.getOrgDailyCost).not.toHaveBeenCalled();
    });

    it('returns 200 with the org-wide cost when allowed', async () => {
      const orgCost = {
        id: 'org',
        aggregation: [],
        change: { ratio: 0, amount: 0 },
      };
      mockCostInsightsAwsService.getOrgDailyCost.mockResolvedValue(
        orgCost as any,
      );

      const app = await buildApp({
        permissions: mockServices.permissions({
          result: AuthorizeResult.ALLOW,
        }),
      });

      const response = await request(app).get('/v1/org/R2%2FP30D%2F2024-01-31');

      expect(response.status).toEqual(200);
      expect(response.body).toEqual(orgCost);
      expect(mockCostInsightsAwsService.getOrgDailyCost).toHaveBeenCalledWith(
        expect.objectContaining({ intervals: 'R2/P30D/2024-01-31' }),
      );
    });
  });

  describe('response cache', () => {
    function buildCacheWithSpy() {
      const set = jest.fn().mockResolvedValue(undefined);
      const cache = mockServices.cache.mock({
        withOptions: jest.fn().mockReturnValue({
          get: jest.fn().mockResolvedValue(undefined),
          set,
          delete: jest.fn().mockResolvedValue(undefined),
        }),
      });
      return { cache, set };
    }

    it('stores a successful response', async () => {
      const { cache, set } = buildCacheWithSpy();
      const orgCost = {
        id: 'org',
        aggregation: [],
        change: { ratio: 0, amount: 0 },
      };
      mockCostInsightsAwsService.getOrgDailyCost.mockResolvedValue(
        orgCost as any,
      );

      const app = await buildApp({
        permissions: mockServices.permissions({
          result: AuthorizeResult.ALLOW,
        }),
        cacheEnable: true,
        cache,
      });

      const response = await request(app).get('/v1/org/R2%2FP30D%2F2024-01-31');

      expect(response.status).toEqual(200);
      expect(set).toHaveBeenCalledTimes(1);
    });

    it('does not store an error response', async () => {
      const { cache, set } = buildCacheWithSpy();

      const app = await buildApp({
        permissions: mockServices.permissions({
          result: AuthorizeResult.ALLOW,
        }),
        cacheEnable: true,
        cache,
      });

      const response = await request(app).get(
        '/v1/project/not-an-account/R2%2FP30D%2F2024-01-31',
      );

      expect(response.status).toEqual(400);
      expect(set).not.toHaveBeenCalled();
    });
  });

  describe('GET /v1/cost-per-app/bill', () => {
    it.each([
      [AuthorizeResult.DENY, 403, 0],
      [AuthorizeResult.ALLOW, 200, 1],
    ])(
      'with the cost read permission at %s answers %i',
      async (result, status, reads) => {
        const getBill = jest.fn().mockResolvedValue([]);
        const app = await buildApp({
          permissions: mockServices.permissions({ result }),
          costPerApp: { getReport: jest.fn(), getBill },
        });

        const response = await request(app).get(
          '/v1/cost-per-app/bill?from=2026-11-01&to=2026-12-01',
        );

        expect(response.status).toEqual(status);
        expect(getBill).toHaveBeenCalledTimes(reads);
      },
    );
  });

  describe('GET /v1/cost-per-app', () => {
    it('is gated by the cost read permission like the other routes', async () => {
      const getReport = jest
        .fn()
        .mockResolvedValue(buildCostPerApp(fixtureInputs()));

      const app = await buildApp({
        permissions: mockServices.permissions({
          result: AuthorizeResult.DENY,
        }),
        costPerApp: { getReport, getBill: jest.fn() },
      });

      const response = await request(app).get('/v1/cost-per-app?month=2026-11');

      expect(response.status).toEqual(403);
      expect(getReport).not.toHaveBeenCalled();
    });

    it('returns the admin table when the permission is granted', async () => {
      const getReport = jest
        .fn()
        .mockResolvedValue(buildCostPerApp(fixtureInputs()));

      const app = await buildApp({
        permissions: mockServices.permissions({
          result: AuthorizeResult.ALLOW,
        }),
        costPerApp: { getReport, getBill: jest.fn() },
      });

      const response = await request(app).get('/v1/cost-per-app?month=2026-11');

      expect(response.status).toEqual(200);
      expect(response.body.bill).toEqual(100);
      expect(getReport).toHaveBeenCalledWith('2026-11');
    });
  });
  describe('GET /v1/cost-per-app with a source address missing', () => {
    it('names each setting with no value and the lines that need it', async () => {
      const app = await buildApp({
        permissions: mockServices.permissions({
          result: AuthorizeResult.ALLOW,
        }),
        costPerApp: {
          getBill: async () => [],
          getReport: async () => buildCostPerApp(fixtureInputs()),
        },
        opencostBaseUrl: 'http://opencost.example',
      });

      const response = await request(app).get('/v1/cost-per-app?month=2026-11');

      expect(response.body.missingSettings).toEqual([
        {
          setting: 'aws.costInsights.thanos.baseUrl',
          lines: ['cluster', 'database', 'files'],
        },
        {
          setting: 'aws.costInsights.usage.databaseVcpus',
          lines: ['database'],
        },
        {
          setting: 'aws.costInsights.usage.volumeStorageClass',
          lines: ['files'],
        },
      ]);
    });
  });

  describe('GET /v1/cost-per-app/entity/:namespace/:kind/:name', () => {
    function fixtureSource() {
      return {
        getBill: jest.fn(),
        getReport: jest
          .fn()
          .mockResolvedValue(buildCostPerApp(fixtureInputs())),
      };
    }

    const denied = () =>
      mockServices.permissions({ result: AuthorizeResult.DENY });

    it('returns 200 to an owner without the cost read permission', async () => {
      const costPerApp = fixtureSource();
      const app = await buildApp({
        permissions: denied(),
        userInfo: OWNER,
        costPerApp,
      });

      const response = await request(app).get(`${OWNER_ROUTE}?month=2026-11`);

      expect(response.status).toEqual(200);
      expect(response.body.app).toEqual('app-a');
      expect(response.body.databaseServer).toBeNull();
      expect(response.body.database.server).toEqual(5);
      expect(response.body.database).not.toHaveProperty('capacityShare');
      expect(response.body.database).not.toHaveProperty('avgActiveSessions');
      expect(costPerApp.getReport).toHaveBeenCalledWith('2026-11');
    });

    it('gives a caller with the permission the share and sessions of the database server', async () => {
      const app = await buildApp({
        permissions: mockServices.permissions({
          result: AuthorizeResult.ALLOW,
        }),
        costPerApp: fixtureSource(),
      });

      const response = await request(app).get(`${OWNER_ROUTE}?month=2026-11`);

      expect(response.status).toEqual(200);
      expect(response.body.database).toMatchObject({
        capacityShare: 0.25,
        avgActiveSessions: 0.5,
      });
    });

    it('never serves an owner the full response cached for a caller with the permission', async () => {
      const url = `${OWNER_ROUTE}?month=2026-11`;
      const fullBody = {
        app: 'app-a',
        database: { server: 5, capacityShare: 0.25, avgActiveSessions: 0.5 },
      };
      // The response cache stores under its own prefix; a cost per app answer is not cached at all.
      const get = jest.fn(async (key: string) =>
        key === `cost-insights:${url}` ? JSON.stringify(fullBody) : undefined,
      );
      const cache = mockServices.cache.mock({
        withOptions: jest.fn().mockReturnValue({
          get,
          set: jest.fn().mockResolvedValue(undefined),
          delete: jest.fn().mockResolvedValue(undefined),
        }),
      });
      const costPerApp = fixtureSource();

      const app = await buildApp({
        permissions: denied(),
        userInfo: OWNER,
        cacheEnable: true,
        cache,
        costPerApp,
      });

      const response = await request(app).get(url);

      expect(response.status).toEqual(200);
      expect(costPerApp.getReport).toHaveBeenCalledWith('2026-11');
      expect(get).not.toHaveBeenCalled();
      expect(response.body.database).not.toHaveProperty('capacityShare');
      expect(response.body.database).not.toHaveProperty('avgActiveSessions');
    });

    it('does not serve a cost per app answer from the cache, while another /v1 route is still served from it', async () => {
      const orgBody = {
        id: 'org',
        aggregation: [],
        change: { ratio: 0, amount: 0 },
      };
      const get = jest.fn(async () => JSON.stringify(orgBody));
      const cache = mockServices.cache.mock({
        withOptions: jest.fn().mockReturnValue({
          get,
          set: jest.fn().mockResolvedValue(undefined),
          delete: jest.fn().mockResolvedValue(undefined),
        }),
      });
      const costPerApp = fixtureSource();
      mockCostInsightsAwsService.getOrgDailyCost.mockClear();
      const app = await buildApp({
        permissions: mockServices.permissions({
          result: AuthorizeResult.ALLOW,
        }),
        cacheEnable: true,
        cache,
        costPerApp,
      });

      const perApp = await request(app).get(`${OWNER_ROUTE}?month=2026-11`);
      const org = await request(app).get('/v1/org/R2%2FP30D%2F2024-01-31');

      expect(perApp.body.database).toMatchObject({ capacityShare: 0.25 });
      expect(costPerApp.getReport).toHaveBeenCalledWith('2026-11');
      expect(org.body).toEqual(orgBody);
      expect(mockCostInsightsAwsService.getOrgDailyCost).not.toHaveBeenCalled();
    });

    it('does not serve a cost per app answer from the cache when the path is written in another case', async () => {
      const get = jest.fn(async () => JSON.stringify({ stale: true }));
      const cache = mockServices.cache.mock({
        withOptions: jest.fn().mockReturnValue({
          get,
          set: jest.fn().mockResolvedValue(undefined),
          delete: jest.fn().mockResolvedValue(undefined),
        }),
      });
      const costPerApp = fixtureSource();
      const app = await buildApp({
        permissions: mockServices.permissions({
          result: AuthorizeResult.ALLOW,
        }),
        cacheEnable: true,
        cache,
        costPerApp,
      });

      const response = await request(app).get('/V1/Cost-Per-App?month=2026-11');

      expect(response.body.stale).toBeUndefined();
      expect(costPerApp.getReport).toHaveBeenCalledWith('2026-11');
    });

    it.each([
      ['does not own the entity', OWNER_ROUTE, NOT_OWNER, undefined],
      [
        'asks for an entity the catalog does not return',
        '/v1/cost-per-app/entity/default/system/app-b',
        OWNER,
        undefined,
      ],
      ['is a service', OWNER_ROUTE, OWNER, mockCredentials.service()],
      [
        'owns an entity of another kind with the app name',
        '/v1/cost-per-app/entity/default/api/app-a',
        OWNER,
        undefined,
      ],
      [
        'owns a System in another namespace with the app name',
        '/v1/cost-per-app/entity/other-ns/system/app-a',
        OWNER,
        undefined,
      ],
      [
        'owns the app but asks for the admin table',
        '/v1/cost-per-app',
        OWNER,
        undefined,
      ],
    ])(
      'returns 403 to a caller without the permission who %s',
      async (_case, path, userInfo, credentials) => {
        const costPerApp = fixtureSource();
        const app = await buildApp({
          permissions: denied(),
          userInfo,
          credentials,
          costPerApp,
        });

        const response = await request(app).get(`${path}?month=2026-11`);

        expect(response.status).toEqual(403);
        expect(costPerApp.getReport).not.toHaveBeenCalled();
      },
    );

    it.each([
      [
        'of the configured kind',
        { kind: 'api' },
        '/v1/cost-per-app/entity/default/API/app-a',
      ],
      [
        'of the configured namespace',
        { namespace: 'other-ns' },
        '/v1/cost-per-app/entity/other-ns/system/app-a',
      ],
    ])(
      'returns 200 to the owner of an entity %s, and 403 to the owner of a System in the default namespace',
      async (_case, appEntity, path) => {
        const app = await buildApp({
          permissions: denied(),
          userInfo: OWNER,
          costPerApp: fixtureSource(),
          appEntity,
        });

        const configured = await request(app).get(`${path}?month=2026-11`);
        const system = await request(app).get(`${OWNER_ROUTE}?month=2026-11`);

        expect(configured.status).toEqual(200);
        expect(configured.body.app).toBe('app-a');
        expect(system.status).toEqual(403);
      },
    );

    it('returns 200 to a caller with the permission for an entity of any kind', async () => {
      const app = await buildApp({
        permissions: mockServices.permissions({
          result: AuthorizeResult.ALLOW,
        }),
        userInfo: NOT_OWNER,
        costPerApp: fixtureSource(),
      });

      const response = await request(app).get(
        '/v1/cost-per-app/entity/default/component/app-a?month=2026-11',
      );

      expect(response.status).toEqual(200);
      expect(response.body.app).toEqual('app-a');
    });

    it('keeps the tag-filtered entity route at 403 for an owner without the permission', async () => {
      const app = await buildApp({
        permissions: denied(),
        userInfo: OWNER,
        costPerApp: fixtureSource(),
      });

      const response = await request(app).get(
        '/v1/entity/default/component/app-a/R2%2FP30D%2F2024-01-31',
      );

      expect(response.status).toEqual(403);
      expect(
        mockCostInsightsAwsService.getCatalogEntityDailyCost,
      ).not.toHaveBeenCalled();
    });

    it('returns 403 to a non-owner even when the cache holds the owner response', async () => {
      const costPerApp = fixtureSource();
      const ownerResponse = { app: 'app-a', month: '2026-11', total: 25 };
      const { cache, get: primedGet } = buildPrimedCache(ownerResponse);

      const app = await buildApp({
        permissions: denied(),
        userInfo: NOT_OWNER,
        cacheEnable: true,
        cache,
        costPerApp,
      });

      const response = await request(app).get(`${OWNER_ROUTE}?month=2026-11`);

      expect(response.status).toEqual(403);
      expect(response.body).not.toEqual(ownerResponse);
      expect(primedGet).not.toHaveBeenCalled();
      expect(costPerApp.getReport).not.toHaveBeenCalled();
    });
  });

  describe('GET /v1/cluster-cost', () => {
    const OPENCOST = 'http://opencost.example';
    const denied = () =>
      mockServices.permissions({ result: AuthorizeResult.DENY });
    const allowed = () =>
      mockServices.permissions({ result: AuthorizeResult.ALLOW });

    // OpenCost answers with one row per app; the fetch is the only OpenCost call.
    function openCost() {
      return jest.spyOn(globalThis, 'fetch').mockImplementation(
        async () =>
          new Response(
            JSON.stringify({
              data: [
                {
                  'app-a': {
                    name: 'app-a',
                    cpuCost: 1,
                    ramCost: 1,
                    totalCost: 2,
                  },
                  'app-b': {
                    name: 'app-b',
                    cpuCost: 3,
                    ramCost: 1,
                    totalCost: 4,
                  },
                },
              ],
            }),
            { status: 200 },
          ),
      );
    }

    afterEach(() => {
      jest.restoreAllMocks();
    });

    it.each([
      ['the cost read permission is denied', '/v1/cluster-cost/yesterday'],
      [
        'the owner of the app System lacks the cost read permission',
        '/v1/cluster-cost/entity/default/system/app-a',
      ],
    ])('returns 403 when %s', async (_case, path) => {
      const fetch = openCost();
      const app = await buildApp({
        permissions: denied(),
        userInfo: OWNER,
        opencostBaseUrl: OPENCOST,
      });

      const response = await request(app).get(path);

      expect(response.status).toEqual(403);
      expect(fetch).not.toHaveBeenCalled();
    });

    it('returns the whole-cluster spend to a caller with the permission', async () => {
      const fetch = openCost();
      const app = await buildApp({
        permissions: allowed(),
        opencostBaseUrl: OPENCOST,
      });

      const response = await request(app).get('/v1/cluster-cost/yesterday');

      expect(response.status).toEqual(200);
      // Both rows cost something but OpenCost gave no efficiency, so the efficiency is unmeasured.
      expect(response.body).toEqual({
        window: 'yesterday',
        spend: 6,
        efficiency: null,
      });
      expect(fetch).toHaveBeenCalledWith(
        `${OPENCOST}/allocation/compute?window=yesterday&aggregate=namespace`,
        expect.anything(),
      );
    });

    it('returns 403 to a service caller without the permission', async () => {
      const app = await buildApp({
        permissions: denied(),
        userInfo: OWNER,
        credentials: mockCredentials.service(),
        opencostBaseUrl: OPENCOST,
      });

      const response = await request(app).get(
        '/v1/cluster-cost/entity/default/system/app-a',
      );

      expect(response.status).toEqual(403);
    });

    it('answers 503 with the not-configured code when no OpenCost address is set', async () => {
      const fetch = openCost();
      const app = await buildApp({ permissions: allowed() });

      const response = await request(app).get('/v1/cluster-cost/yesterday');

      expect(response.status).toEqual(503);
      expect(response.body.code).toEqual('opencost-not-configured');
      expect(fetch).not.toHaveBeenCalled();
    });

    it('keeps the cluster answer out of the response cache, and stores the day it read instead', async () => {
      openCost();
      const set = jest.fn().mockResolvedValue(undefined);
      const cache = mockServices.cache.mock({
        get: jest.fn().mockResolvedValue(undefined),
        set,
        withOptions: jest.fn().mockReturnValue({
          get: jest.fn().mockResolvedValue(undefined),
          set,
          delete: jest.fn().mockResolvedValue(undefined),
        }),
      });
      const app = await buildApp({
        permissions: allowed(),
        cacheEnable: true,
        cache,
        opencostBaseUrl: OPENCOST,
      });

      const response = await request(app).get('/v1/cluster-cost/yesterday');

      expect(response.status).toEqual(200);
      const keys = set.mock.calls.map(([key]) => key as string);
      expect(keys.some(key => key.startsWith('cost-insights:'))).toBe(false);
      expect(
        keys.some(key =>
          /^cluster-cost:[0-9a-f]{12}:yesterday:namespace:/.test(key),
        ),
      ).toBe(true);
    });
  });
});
