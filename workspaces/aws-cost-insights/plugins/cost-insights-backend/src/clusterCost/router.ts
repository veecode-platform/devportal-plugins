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
import Router from 'express-promise-router';
import { HttpAuthService, LoggerService } from '@backstage/backend-plugin-api';
import { CatalogService } from '@backstage/plugin-catalog-node';
import { costPerAppAccessOf, CostSourceError } from '../costPerApp/router';
import {
  aggregateOf,
  ClusterAllocation,
  entityTarget,
  findAllocation,
  yesterdaySpend,
} from './allocations';
import { ClusterCostSource } from './source';

/** The code the cards read to tell a portal without OpenCost from an outage. */
export const OPENCOST_NOT_CONFIGURED = 'opencost-not-configured';

// Entity names as the catalog accepts them, checked before they reach a lookup.
const NAME = /^[A-Za-z0-9]([A-Za-z0-9._-]{0,61}[A-Za-z0-9])?$/;

function notConfigured(response: express.Response): void {
  response.status(503).json({
    error: 'cluster cost is not configured on this portal',
    code: OPENCOST_NOT_CONFIGURED,
  });
}

// Answers 502 and returns undefined when the cost source failed; any other
// error is not this route's to answer. The reason goes to the log only.
async function readOrReport(
  read: () => Promise<Record<string, ClusterAllocation>>,
  response: express.Response,
  logger: LoggerService,
): Promise<Record<string, ClusterAllocation> | undefined> {
  try {
    return await read();
  } catch (error) {
    if (error instanceof CostSourceError) {
      logger.warn(`Cluster cost not read: ${error.message}`);
      response
        .status(502)
        .json({ error: 'cost source is unavailable', source: error.source });
      return undefined;
    }
    throw error;
  }
}

/**
 * The cluster cost routes. Both answer only to a caller with the cost read
 * permission.
 */
export function createClusterCostRouter(options: {
  source: ClusterCostSource;
  catalog: CatalogService;
  httpAuth: HttpAuthService;
  logger: LoggerService;
}): express.Router {
  const { source, catalog, httpAuth, logger } = options;
  const router = Router();

  router.get('/v1/cluster-cost/yesterday', async (_request, response) => {
    if (costPerAppAccessOf(response) !== 'full') {
      response
        .status(403)
        .json({ error: 'the cost read permission is needed' });
      return;
    }
    if (!source.configured) {
      notConfigured(response);
      return;
    }

    const allocations = await readOrReport(
      () => source.allocations('yesterday', 'namespace'),
      response,
      logger,
    );
    if (!allocations) {
      return;
    }
    response.json({ window: 'yesterday', ...yesterdaySpend(allocations) });
  });

  router.get(
    '/v1/cluster-cost/entity/:namespace/:kind/:name',
    async (request, response) => {
      if (costPerAppAccessOf(response) !== 'full') {
        response
          .status(403)
          .json({ error: 'the cost read permission is needed' });
        return;
      }
      const { namespace, kind, name } = request.params;
      if (![namespace, kind, name].every(part => NAME.test(part))) {
        response
          .status(400)
          .json({ error: 'namespace, kind and name must be entity names' });
        return;
      }
      if (!source.configured) {
        notConfigured(response);
        return;
      }

      const entity = await catalog.getEntityByRef(
        { namespace, kind, name },
        { credentials: await httpAuth.credentials(request) },
      );
      if (!entity) {
        response.status(404).json({ error: 'entity not found' });
        return;
      }

      const target = entityTarget(entity);
      const allocations = await readOrReport(
        () => source.allocations('7d', aggregateOf(target)),
        response,
        logger,
      );
      if (!allocations) {
        return;
      }
      response.json({
        window: '7d',
        allocation: findAllocation(allocations, target),
      });
    },
  );

  return router;
}
