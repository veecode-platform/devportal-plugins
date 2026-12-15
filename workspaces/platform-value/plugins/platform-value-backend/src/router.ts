import {
  HttpAuthService,
  LoggerService,
  PermissionsService,
} from '@backstage/backend-plugin-api';
import { InputError, NotAllowedError } from '@backstage/errors';
import { AuthorizeResult } from '@backstage/plugin-permission-common';
import express from 'express';
import Router from 'express-promise-router';
import { z } from 'zod/v3';
import { platformValueReadPermission } from '@veecode-platform/backstage-plugin-platform-value-common';
import { PlatformValueService } from './service/PlatformValueService';

const DEFAULT_DAYS = 28;
const MAX_DAYS = 366;

const daysSchema = z
  .string()
  .regex(/^\d+$/)
  .transform(Number)
  .refine(days => days >= 1 && days <= MAX_DAYS);

export type RouterService = Pick<
  PlatformValueService,
  'getSummary' | 'getSeries' | 'getTimeSaved' | 'triggerCollection'
>;

export interface RouterOptions {
  httpAuth: HttpAuthService;
  permissions: PermissionsService;
  service: RouterService;
  logger: LoggerService;
}

function readDays(value: unknown): number {
  if (value === undefined) {
    return DEFAULT_DAYS;
  }
  const parsed = daysSchema.safeParse(value);
  if (!parsed.success) {
    throw new InputError(`days must be a whole number from 1 to ${MAX_DAYS}`);
  }
  return parsed.data;
}

export async function createRouter({
  httpAuth,
  permissions,
  service,
  logger,
}: RouterOptions): Promise<express.Router> {
  const router = Router();
  router.get('/health', (_req, res) => {
    res.json({ status: 'ok' });
  });
  router.use(express.json());

  async function requireRead(req: express.Request): Promise<void> {
    const credentials = await httpAuth.credentials(req, { allow: ['user'] });
    const [decision] = await permissions.authorize(
      [{ permission: platformValueReadPermission }],
      { credentials },
    );
    if (decision.result !== AuthorizeResult.ALLOW) {
      throw new NotAllowedError();
    }
  }

  router.get('/summary', async (req, res) => {
    await requireRead(req);
    res.json(await service.getSummary(readDays(req.query.days)));
  });

  router.get('/measures/:id/series', async (req, res) => {
    await requireRead(req);
    res.json(await service.getSeries(req.params.id, readDays(req.query.days)));
  });

  router.get('/time-saved', async (req, res) => {
    await requireRead(req);
    res.json(await service.getTimeSaved(readDays(req.query.days)));
  });

  router.post('/collect', async (req, res) => {
    await requireRead(req);
    logger.info('Platform value collection requested');
    await service.triggerCollection();
    res.status(202).json({ status: 'accepted' });
  });

  return router;
}
