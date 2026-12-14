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
}): Promise<express.Express> {
  const config = readCostInsightsAwsConfig(
    new ConfigReader({
      aws: {
        costInsights: {
          cache: { enable: options.cacheEnable ?? false },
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

  describe('GET /v1/cost-per-app', () => {
    it('is gated by the cost read permission like the other routes', async () => {
      const getReport = jest
        .fn()
        .mockResolvedValue(buildCostPerApp(fixtureInputs()));

      const app = await buildApp({
        permissions: mockServices.permissions({
          result: AuthorizeResult.DENY,
        }),
        costPerApp: { getReport },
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
        costPerApp: { getReport },
      });

      const response = await request(app).get('/v1/cost-per-app?month=2026-11');

      expect(response.status).toEqual(200);
      expect(response.body.bill).toEqual(100);
      expect(getReport).toHaveBeenCalledWith('2026-11');
    });
  });
  describe('GET /v1/cost-per-app/entity/:namespace/:kind/:name', () => {
    function fixtureSource() {
      return {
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
      expect(costPerApp.getReport).toHaveBeenCalledWith('2026-11');
    });

    it('gives an owner without the permission no share or sessions of the database server', async () => {
      const app = await buildApp({
        permissions: denied(),
        userInfo: OWNER,
        costPerApp: fixtureSource(),
      });

      const response = await request(app).get(`${OWNER_ROUTE}?month=2026-11`);

      expect(response.status).toEqual(200);
      expect(response.body.database.server).toEqual(5);
      expect(response.body.database).not.toHaveProperty('capacityShare');
      expect(response.body.database).not.toHaveProperty('avgActiveSessions');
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
      // The response cache stores under its own prefix.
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

      const app = await buildApp({
        permissions: denied(),
        userInfo: OWNER,
        cacheEnable: true,
        cache,
        costPerApp: fixtureSource(),
      });

      const response = await request(app).get(url);

      expect(response.status).toEqual(200);
      expect(get).toHaveBeenCalledWith(`cost-insights:owner:${url}`);
      expect(response.body.database).not.toHaveProperty('capacityShare');
      expect(response.body.database).not.toHaveProperty('avgActiveSessions');
    });

    it('returns 403 to a caller without the permission who does not own the entity', async () => {
      const costPerApp = fixtureSource();
      const app = await buildApp({
        permissions: denied(),
        userInfo: NOT_OWNER,
        costPerApp,
      });

      const response = await request(app).get(`${OWNER_ROUTE}?month=2026-11`);

      expect(response.status).toEqual(403);
      expect(costPerApp.getReport).not.toHaveBeenCalled();
    });

    it('returns 403 to a caller without the permission for an entity the catalog does not return', async () => {
      const costPerApp = fixtureSource();
      const app = await buildApp({
        permissions: denied(),
        userInfo: OWNER,
        costPerApp,
      });

      const response = await request(app).get(
        '/v1/cost-per-app/entity/default/system/app-b?month=2026-11',
      );

      expect(response.status).toEqual(403);
      expect(costPerApp.getReport).not.toHaveBeenCalled();
    });

    it('returns 403 to a service caller without the permission', async () => {
      const costPerApp = fixtureSource();
      const app = await buildApp({
        permissions: denied(),
        userInfo: OWNER,
        credentials: mockCredentials.service(),
        costPerApp,
      });

      const response = await request(app).get(`${OWNER_ROUTE}?month=2026-11`);

      expect(response.status).toEqual(403);
      expect(costPerApp.getReport).not.toHaveBeenCalled();
    });

    it('returns 403 to an owner without the permission of an entity of another kind with the app name', async () => {
      const costPerApp = fixtureSource();
      const app = await buildApp({
        permissions: denied(),
        userInfo: OWNER,
        costPerApp,
      });

      const response = await request(app).get(
        '/v1/cost-per-app/entity/default/api/app-a?month=2026-11',
      );

      expect(response.status).toEqual(403);
      expect(costPerApp.getReport).not.toHaveBeenCalled();
    });

    it('returns 403 to an owner without the permission of a System in another namespace with the app name', async () => {
      const costPerApp = fixtureSource();
      const app = await buildApp({
        permissions: denied(),
        userInfo: OWNER,
        costPerApp,
      });

      const response = await request(app).get(
        '/v1/cost-per-app/entity/other-ns/system/app-a?month=2026-11',
      );

      expect(response.status).toEqual(403);
      expect(costPerApp.getReport).not.toHaveBeenCalled();
    });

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

    it('returns 200 to a caller with the permission who does not own the entity', async () => {
      const costPerApp = fixtureSource();
      const app = await buildApp({
        permissions: mockServices.permissions({
          result: AuthorizeResult.ALLOW,
        }),
        userInfo: NOT_OWNER,
        costPerApp,
      });

      const response = await request(app).get(`${OWNER_ROUTE}?month=2026-11`);

      expect(response.status).toEqual(200);
      expect(response.body.app).toEqual('app-a');
    });

    it('keeps the admin table at 403 for an owner without the permission', async () => {
      const costPerApp = fixtureSource();
      const app = await buildApp({
        permissions: denied(),
        userInfo: OWNER,
        costPerApp,
      });

      const response = await request(app).get('/v1/cost-per-app?month=2026-11');

      expect(response.status).toEqual(403);
      expect(costPerApp.getReport).not.toHaveBeenCalled();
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
});
