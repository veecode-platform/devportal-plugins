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
import Router from 'express-promise-router';
import { CostInsightsAwsService } from './types';
import {
  BackstageCredentials,
  CacheService,
  HttpAuthService,
  LoggerService,
  PermissionsService,
  UserInfoService,
} from '@backstage/backend-plugin-api';
import { CompoundEntityRef, RELATION_OWNED_BY } from '@backstage/catalog-model';
import { CatalogService } from '@backstage/plugin-catalog-node';
import { AuthorizeResult } from '@backstage/plugin-permission-common';
import { NotAllowedError } from '@backstage/errors';
import { costInsightsAwsReadPermission } from '@aws/cost-insights-plugin-for-backstage-common';
import { CostInsightsCache } from '../cache';
import {
  CostPerAppAccess,
  costPerAppAccessOf,
  createCostPerAppRouter,
  CostPerAppSource,
  ownerRouteEntityRef,
  setCostPerAppAccess,
} from '../costPerApp/router';
import { missingSettings } from '../costPerApp/missingSettings';
import { createClusterCostRouter } from '../clusterCost/router';
import { ClusterCostSource } from '../clusterCost/source';
import { CostInsightsAwsConfig } from '../config';
import { MiddlewareFactory } from '@backstage/backend-defaults/rootHttpRouter';
import { Config } from '@backstage/config';

export interface RouterOptions {
  logger: LoggerService;
  costInsightsAwsService: CostInsightsAwsService;
  httpAuth: HttpAuthService;
  cache: CacheService;
  config: CostInsightsAwsConfig;
  rootConfig: Config;
  permissions: PermissionsService;
  catalog: CatalogService;
  userInfo: UserInfoService;
  costPerApp?: CostPerAppSource;
}

// An app is the entity of the configured kind and namespace that carries its
// name. Cost rows are keyed by that name alone, so an owner of an entity of
// another kind or namespace with the same name must not read them.
function isAppEntity(
  entityRef: CompoundEntityRef,
  appEntity: CostInsightsAwsConfig['costPerApp']['appEntity'],
): boolean {
  const same = (a: string, b: string) =>
    a.toLocaleLowerCase('en-US') === b.toLocaleLowerCase('en-US');
  return (
    same(entityRef.kind, appEntity.kind) &&
    same(entityRef.namespace, appEntity.namespace)
  );
}

// True when the caller is a user and one of the entity's ownedBy relations
// points at the user or at one of the user's groups. The entity is read with
// the caller's credentials, so an entity they cannot see is not theirs.
async function callerOwnsEntity(options: {
  catalog: CatalogService;
  userInfo: UserInfoService;
  credentials: BackstageCredentials;
  entityRef: CompoundEntityRef;
}): Promise<boolean> {
  const { catalog, userInfo, credentials, entityRef } = options;
  if (
    (credentials.principal as { type?: unknown } | undefined)?.type !== 'user'
  ) {
    return false;
  }

  const entity = await catalog.getEntityByRef(entityRef, { credentials });
  if (!entity) {
    return false;
  }

  // Entity refs compare without case, as the catalog compares them.
  const lower = (ref: string) => ref.toLocaleLowerCase('en-US');
  const { ownershipEntityRefs } = await userInfo.getUserInfo(credentials);
  const claims = new Set(ownershipEntityRefs.map(lower));
  return (entity.relations ?? []).some(
    relation =>
      relation.type === RELATION_OWNED_BY &&
      claims.has(lower(relation.targetRef)),
  );
}

export async function createRouter(
  options: RouterOptions,
): Promise<express.Router> {
  const {
    logger,
    costInsightsAwsService,
    config,
    cache,
    httpAuth,
    rootConfig,
    permissions,
    catalog,
    userInfo,
    costPerApp,
  } = options;

  const router = Router();
  router.use(express.json());

  // Gate every /v1/* route behind the cost-insights-aws.cost.read
  // permission. This is registered as router-level middleware ahead of the
  // cache layer below (not inlined per-handler) so a DENY is rejected
  // *before* the cache middleware ever gets a chance to serve a cached
  // response — a cache hit must never bypass authorization. Mounting on
  // '/v1' also structurally excludes /health, which stays unauthenticated.
  //
  // Without the permission, a user may still read the owner route of an app
  // they own. Every other /v1 route, including the admin table, the
  // cluster cost routes and the tag-filtered /v1/entity route, stays behind
  // the permission: an owner can edit the tags and annotations in their own
  // catalog-info.
  async function authorizeV1(
    request: express.Request,
  ): Promise<CostPerAppAccess> {
    const credentials = await httpAuth.credentials(request);
    const [decision] = await permissions.authorize(
      [{ permission: costInsightsAwsReadPermission }],
      { credentials },
    );
    if (decision.result === AuthorizeResult.ALLOW) {
      return 'full';
    }

    const entityRef = ownerRouteEntityRef(request.path);
    if (
      entityRef &&
      isAppEntity(entityRef, config.costPerApp.appEntity) &&
      (await callerOwnsEntity({ catalog, userInfo, credentials, entityRef }))
    ) {
      return 'owner';
    }

    throw new NotAllowedError();
  }

  // The decision travels with the response, so the owner route trims its
  // answer without asking the permission again.
  router.use('/v1', (request, response, next) => {
    authorizeV1(request)
      .then(access => {
        setCostPerAppAccess(response, access);
        next();
      })
      .catch(next);
  });

  let cacheClient: CostInsightsCache | undefined;
  if (config.cache.enable) {
    cacheClient = CostInsightsCache.fromConfig(config, { cache, logger });

    router.use((req, res, next) => {
      // The cost per app reads days the hourly task keeps adding, so a cached
      // answer would hide them; its source caches the Cost Explorer bill instead.
      // The cluster reads are kept by their own source: yesterday for the UTC
      // day, the 7-day read for an hour. Express matches routes without regard
      // to case, so the check does too.
      const path = req.path.toLowerCase();
      if (
        path.startsWith('/v1/cost-per-app') ||
        path.startsWith('/v1/cluster-cost')
      ) {
        next();
        return;
      }
      // The owner's view of a URL is smaller than the full one, so the two are
      // cached apart: a full answer must never be served to an owner.
      const cacheKey =
        costPerAppAccessOf(res) === 'full'
          ? req.originalUrl
          : `owner:${req.originalUrl}`;

      if (cacheClient) {
        cacheClient.get(cacheKey).then(e => {
          if (e) {
            res.send(JSON.parse(e));
          } else {
            const originalJson = res.json;
            res.json = data => {
              // Only successful responses are cached; an error must be retried, not served for a day.
              if (cacheClient && res.statusCode < 400) {
                cacheClient.set(cacheKey, JSON.stringify(data));
              }
              return originalJson.call(res, data);
            };
            next();
          }
        });
      }
    });
  }

  if (costPerApp) {
    router.use(
      createCostPerAppRouter({
        source: costPerApp,
        catalog,
        httpAuth,
        missingSettings: missingSettings(config.costPerApp),
      }),
    );
  }

  router.use(
    createClusterCostRouter({
      source: new ClusterCostSource({
        baseUrl: config.costPerApp.opencostBaseUrl,
        cache: config.cache.enable ? cache : undefined,
        cacheTtlMs: config.cache.defaultTtl,
        cacheReadTimeoutMs: config.cache.readTimeout,
      }),
      catalog,
      httpAuth,
      logger,
    }),
  );

  router.get(
    '/v1/entity/:namespace/:kind/:name/:intervals',
    async (request, response) => {
      const { namespace, kind, name, intervals } = request.params;

      const data = await costInsightsAwsService.getCatalogEntityDailyCost({
        entityRef: {
          kind,
          namespace,
          name,
        },
        intervals,
        credentials: await httpAuth.credentials(request),
      });

      response.status(200).json(data);
    },
  );

  router.get('/v1/projects', async (request, response) => {
    const projects = await costInsightsAwsService.listProjects({
      credentials: await httpAuth.credentials(request),
    });

    response.status(200).json({ projects });
  });

  router.get('/v1/project/:project/:intervals', async (request, response) => {
    const { project, intervals } = request.params;

    // Projects are AWS account ids; reject anything else before it reaches
    // the Cost Explorer filter.
    if (!/^\d{12}$/.test(project)) {
      response
        .status(400)
        .json({ error: 'project must be a 12-digit AWS account id' });
      return;
    }

    const data = await costInsightsAwsService.getProjectDailyCost({
      project,
      intervals,
      credentials: await httpAuth.credentials(request),
    });

    response.status(200).json(data);
  });

  router.get('/v1/org/:intervals', async (request, response) => {
    const { intervals } = request.params;

    const data = await costInsightsAwsService.getOrgDailyCost({
      intervals,
      credentials: await httpAuth.credentials(request),
    });

    response.status(200).json(data);
  });

  router.get('/health', (_, response) => {
    logger.info('PONG!');
    response.json({ status: 'ok' });
  });

  const middleware = MiddlewareFactory.create({ logger, config: rootConfig });
  router.use(middleware.error());

  return router;
}

export * from './CostExplorerCostInsightsAwsService';
