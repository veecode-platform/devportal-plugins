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
import { HttpAuthService } from '@backstage/backend-plugin-api';
import { CompoundEntityRef } from '@backstage/catalog-model';
import { CatalogService } from '@backstage/plugin-catalog-node';
import { costPerAppAccessOf, CostSourceError } from '../costPerApp/router';
import {
  aggregateOf,
  ClusterAllocation,
  CostTarget,
  entityTarget,
  findAllocation,
  hasCostAnnotation,
  yesterdaySpend,
} from './allocations';
import { ClusterCostSource } from './source';

/** The code the cards read to tell a portal without OpenCost from an outage. */
export const OPENCOST_NOT_CONFIGURED = 'opencost-not-configured';

// Entity names as the catalog accepts them, checked before they reach a lookup.
const NAME = /^[A-Za-z0-9]([A-Za-z0-9._-]{0,61}[A-Za-z0-9])?$/;

const ENTITY_PATH = /^\/cluster-cost\/entity\/([^/]+)\/([^/]+)\/([^/]+)\/?$/i;

/**
 * The entity named by a cluster entity route, as the /v1 gate sees its path
 * below the mount. Undefined for any other path, and for names the catalog
 * would not accept, so such a request gets the same answer as a non-owner.
 */
export function clusterEntityRouteRef(
  path: string,
): CompoundEntityRef | undefined {
  const match = ENTITY_PATH.exec(path);
  if (!match) {
    return undefined;
  }
  let parts: string[];
  try {
    parts = match.slice(1).map(decodeURIComponent);
  } catch {
    return undefined;
  }
  const [namespace, kind, name] = parts;
  if (![namespace, kind, name].every(part => NAME.test(part))) {
    return undefined;
  }
  return { namespace, kind, name };
}

function notConfigured(response: express.Response): void {
  response.status(503).json({
    error: 'cluster cost is not configured on this portal',
    code: OPENCOST_NOT_CONFIGURED,
  });
}

// Answers 502 and returns undefined when the cost source failed; any other
// error is not this route's to answer.
async function readOrReport(
  read: () => Promise<Record<string, ClusterAllocation>>,
  response: express.Response,
): Promise<Record<string, ClusterAllocation> | undefined> {
  try {
    return await read();
  } catch (error) {
    if (error instanceof CostSourceError) {
      response
        .status(502)
        .json({ error: 'cost source is unavailable', source: error.source });
      return undefined;
    }
    throw error;
  }
}

/**
 * The cluster cost routes behind the cost read permission. The whole-cluster
 * figures need the permission. An entity's figure needs it too, unless the
 * caller is the owner of an app System and the entity carries no cost
 * annotation: then the server reads the row named after the app alone.
 */
export function createClusterCostRouter(options: {
  source: ClusterCostSource;
  catalog: CatalogService;
  httpAuth: HttpAuthService;
}): express.Router {
  const { source, catalog, httpAuth } = options;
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
    );
    if (!allocations) {
      return;
    }
    response.json({ window: 'yesterday', ...yesterdaySpend(allocations) });
  });

  router.get(
    '/v1/cluster-cost/entity/:namespace/:kind/:name',
    async (request, response) => {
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

      let target: CostTarget;
      if (costPerAppAccessOf(response) === 'full') {
        target = entityTarget(entity);
      } else if (hasCostAnnotation(entity)) {
        // The owner may point an annotation at another app, so the row it
        // names is not theirs to read.
        response.status(403).json({
          error:
            'the cost read permission is needed: this entity has cost annotations',
        });
        return;
      } else {
        target = { kind: 'namespace', candidates: [entity.metadata.name] };
      }

      const allocations = await readOrReport(
        () => source.allocations('7d', aggregateOf(target)),
        response,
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
