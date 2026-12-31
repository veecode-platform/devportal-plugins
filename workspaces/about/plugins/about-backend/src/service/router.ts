import {
  BackstageCredentials,
  HttpAuthService,
  LoggerService,
  PermissionsService,
} from '@backstage/backend-plugin-api';
import { AuthorizeResult } from '@backstage/plugin-permission-common';
import express from 'express';
import Router from 'express-promise-router';
import { AboutBackendApi } from '../api';
import { Config } from '@backstage/config';
import { aboutHostReadPermission } from '../permissions';

const HOST_NOT_ALLOWED = `Not reported: requires the permission ${aboutHostReadPermission.name}`;
const HOST_NOT_CHECKED = `Not reported: the permission ${aboutHostReadPermission.name} could not be checked`;

// The versions do not depend on the permission, so they do not wait for a
// permission service that never answers.
const PERMISSION_TIMEOUT_MS = 2000;

/** @public */
export interface RouterOptions {
  aboutBackendApi?: AboutBackendApi;
  logger?: LoggerService;
  config?: Config;
  /** Without `permissions` and `httpAuth`, the router does not report the host. */
  permissions?: PermissionsService;
  httpAuth?: HttpAuthService;
}

export async function createRouter(
  options: RouterOptions = {},
): Promise<express.Router> {
  const { logger, permissions, httpAuth } = options;
  const aboutBackendApi = options.aboutBackendApi ?? new AboutBackendApi();

  /** The text that takes the place of the host, or undefined when the user may read it. */
  const hostRefusal = async (
    credentials: BackstageCredentials | undefined,
  ): Promise<string | undefined> => {
    if (!permissions || !credentials) {
      return HOST_NOT_ALLOWED;
    }
    let timer: NodeJS.Timeout | undefined;
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(
        () => reject(new Error(`no answer in ${PERMISSION_TIMEOUT_MS} ms`)),
        PERMISSION_TIMEOUT_MS,
      );
    });
    try {
      const [decision] = await Promise.race([
        permissions.authorize([{ permission: aboutHostReadPermission }], {
          credentials,
        }),
        timeout,
      ]);
      return decision.result === AuthorizeResult.ALLOW
        ? undefined
        : HOST_NOT_ALLOWED;
    } catch (error) {
      logger?.warn(
        `The permission ${aboutHostReadPermission.name} was not checked, so the host was not reported: ${error}`,
      );
      return HOST_NOT_CHECKED;
    } finally {
      clearTimeout(timer);
    }
  };

  const router = Router();
  router.use(express.json());

  router.get('/info', async (req, response) => {
    const credentials = await httpAuth?.credentials(req);
    const info = await aboutBackendApi.listInfo();
    const refusal = await hostRefusal(credentials);

    response
      .status(200)
      .json(
        refusal === undefined
          ? info
          : { ...info, operatingSystem: refusal, resourceUtilization: refusal },
      );
  });

  return router;
}
