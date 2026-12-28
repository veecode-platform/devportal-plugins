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
import { fromMicros, Micros } from './allocate';
import {
  AppCost,
  COST_LINE_DEFINITIONS,
  COST_LINE_KEYS,
  CostAmounts,
  CostLineKey,
  CostPerAppReport,
  CostPerAppSort,
  Coverage,
  DatabaseDetail,
  DatabaseServer,
  LineValue,
  PlatformCost,
  sortRows,
} from './costPerApp';

export type CostSourceName = 'opencost' | 'aws-bill' | 'thanos';

export class CostSourceError extends Error {
  constructor(readonly source: CostSourceName, message: string) {
    super(message);
    this.name = 'CostSourceError';
  }
}

export interface CostPerAppSource {
  getReport(month: string): Promise<CostPerAppReport>;
}

const MONTH_PATTERN = /^\d{4}-(0[1-9]|1[0-2])$/;
const SORTS: readonly CostPerAppSort[] = ['total', 'databaseAndFiles'];

/**
 * What the /v1 gate allowed the caller: the full response with the cost read
 * permission, or the owner's view of their own app without it.
 */
export type CostPerAppAccess = 'full' | 'owner';

const ACCESS_LOCAL = 'costPerAppAccess';

export function setCostPerAppAccess(
  response: express.Response,
  access: CostPerAppAccess,
): void {
  response.locals[ACCESS_LOCAL] = access;
}

// Only an explicit full grant gets the full response.
export function costPerAppAccessOf(
  response: express.Response,
): CostPerAppAccess {
  return response.locals[ACCESS_LOCAL] === 'full' ? 'full' : 'owner';
}

// The owner route as the /v1 gate sees it, below its mount. Express matches
// routes without case and with an optional trailing slash, so this does too.
const OWNER_PATH = /^\/cost-per-app\/entity\/([^/]+)\/([^/]+)\/([^/]+)\/?$/i;

// The entity named by an owner route path, decoded the way Express decodes the
// route params. Undefined for any other path.
export function ownerRouteEntityRef(
  path: string,
): CompoundEntityRef | undefined {
  const match = OWNER_PATH.exec(path);
  if (!match) {
    return undefined;
  }
  try {
    const [namespace, kind, name] = match.slice(1).map(decodeURIComponent);
    return { namespace, kind, name };
  } catch {
    return undefined;
  }
}

function queryString(value: unknown): string | undefined {
  return typeof value === 'string' ? value : undefined;
}

function monthParam(
  request: express.Request,
  response: express.Response,
): string | undefined {
  const month = queryString(request.query.month);
  if (month && MONTH_PATTERN.test(month)) {
    return month;
  }
  response.status(400).json({ error: 'month must be YYYY-MM' });
  return undefined;
}

function lineMeta(key: CostLineKey) {
  return { key, ...COST_LINE_DEFINITIONS[key] };
}

function valueJson(value: LineValue) {
  return value.status === 'ok'
    ? { status: 'ok' as const, amount: fromMicros(value.amount) }
    : { status: 'unavailable' as const, amount: null };
}

function nullableUsd(value: Micros | null): number | null {
  return value === null ? null : fromMicros(value);
}

function amountsJson(amounts: CostAmounts) {
  return Object.fromEntries(
    COST_LINE_KEYS.map(key => [key, valueJson(amounts[key])]),
  );
}

function platformJson(platform: PlatformCost) {
  return {
    services: valueJson(platform.services),
    sharedAws: valueJson(platform.sharedAws),
    total: nullableUsd(platform.total),
  };
}

// The owner gets the app's own amounts and database size, which they can read
// in the database anyway. The capacity share is the server amount divided by
// the instance cost, and the average sessions give that share with the server's
// vCPU count, so either one turns the server amount into the instance total.
function detailJson(detail: DatabaseDetail | null, full = true) {
  if (detail === null) {
    return null;
  }
  const own = {
    server: fromMicros(detail.server),
    idle: fromMicros(detail.idle),
    data: fromMicros(detail.data),
  };
  return full
    ? {
        ...own,
        avgActiveSessions: detail.avgActiveSessions,
        capacityShare: detail.capacityShare,
        sizeBytes: detail.sizeBytes,
      }
    : { ...own, sizeBytes: detail.sizeBytes };
}

function serverJson(server: DatabaseServer | null) {
  if (server === null) {
    return null;
  }
  return {
    instanceCost: fromMicros(server.instanceCost),
    dataCost: fromMicros(server.dataCost),
    usedByApps: fromMicros(server.usedByApps),
    usedByOther: fromMicros(server.usedByOther),
    unused: fromMicros(server.unused),
    unusedShare: server.unusedShare,
    vcpus: server.vcpus,
    idleRule: server.idleRule,
    totalSizeBytes: server.totalSizeBytes,
  };
}

// The whole server's totals would let an owner subtract the other apps' costs,
// so this response never carries them. A caller without the cost read
// permission also gets no ratio of the server: see ownerDetailJson.
export function appJson(
  row: AppCost,
  month: string,
  access: CostPerAppAccess,
  coverage: Coverage,
) {
  return {
    app: row.app,
    month,
    currency: 'USD',
    coverage,
    lines: COST_LINE_KEYS.map(key => ({
      ...lineMeta(key),
      ...valueJson(row.amounts[key]),
    })),
    database: detailJson(row.database, access === 'full'),
    databaseAndFiles: nullableUsd(row.databaseAndFiles),
    total: nullableUsd(row.total),
    databaseServer: null,
  };
}

export function tableJson(
  report: CostPerAppReport,
  month: string,
  rows: readonly AppCost[],
) {
  return {
    month,
    currency: 'USD',
    coverage: report.coverage,
    bill: fromMicros(report.bill),
    columns: COST_LINE_KEYS.map(lineMeta),
    rows: rows.map(row => ({
      app: row.app,
      amounts: amountsJson(row.amounts),
      database: detailJson(row.database),
      databaseAndFiles: nullableUsd(row.databaseAndFiles),
      total: nullableUsd(row.total),
    })),
    platform: platformJson(report.platform),
    unassigned: {
      amounts: amountsJson(report.unassigned.amounts),
      databaseAndFiles: nullableUsd(report.unassigned.databaseAndFiles),
      total: nullableUsd(report.unassigned.total),
    },
    databaseServer: serverJson(report.databaseServer),
  };
}

async function loadReport(
  source: CostPerAppSource,
  month: string,
  response: express.Response,
): Promise<CostPerAppReport | undefined> {
  try {
    return await source.getReport(month);
  } catch (error) {
    if (error instanceof CostSourceError) {
      response
        .status(502)
        .json({ error: 'cost source unavailable', source: error.source });
      return undefined;
    }
    throw error;
  }
}

export function createCostPerAppRouter(options: {
  source: CostPerAppSource;
  catalog: CatalogService;
  httpAuth: HttpAuthService;
}): express.Router {
  const { source, catalog, httpAuth } = options;
  const router = Router();

  router.get('/v1/cost-per-app', async (request, response) => {
    const month = monthParam(request, response);
    if (!month) {
      return;
    }

    const sort = queryString(request.query.sort) ?? 'total';
    if (!SORTS.includes(sort as CostPerAppSort)) {
      response
        .status(400)
        .json({ error: 'sort must be total or databaseAndFiles' });
      return;
    }

    const report = await loadReport(source, month, response);
    if (!report) {
      return;
    }

    response.json(
      tableJson(report, month, sortRows(report.rows, sort as CostPerAppSort)),
    );
  });

  // The owner's view of one app. The app is the entity's name, read from the
  // catalog with the caller's credentials, so an entity the caller cannot see
  // answers 404.
  router.get(
    '/v1/cost-per-app/entity/:namespace/:kind/:name',
    async (request, response) => {
      const { namespace, kind, name } = request.params;
      const month = monthParam(request, response);
      if (!month) {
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

      const report = await loadReport(source, month, response);
      if (!report) {
        return;
      }

      const app = entity.metadata.name;
      const row = report.rows.find(candidate => candidate.app === app);
      if (!row) {
        response
          .status(404)
          .json({ error: 'no cost recorded for the app in the month' });
        return;
      }

      response.json(
        appJson(row, month, costPerAppAccessOf(response), report.coverage),
      );
    },
  );

  return router;
}
