import {
  coreServices,
  createBackendPlugin,
} from '@backstage/backend-plugin-api';
import { actionsRegistryServiceRef } from '@backstage/backend-plugin-api/alpha';
import { catalogServiceRef } from '@backstage/plugin-catalog-node';
import express from 'express';
import { registerAppLogsAction } from './action';
import { type AppLogsSettings, readAppLogsConfig } from './config';
import { LokiClient } from './loki';
import { appLogsPermissions } from './permissions';

/**
 * Lets the owner of an app read its logs through the portal's MCP server.
 *
 * @public
 */
export const appLogsPlugin = createBackendPlugin({
  pluginId: 'app-logs',
  register(env) {
    env.registerInit({
      deps: {
        actionsRegistry: actionsRegistryServiceRef,
        auditor: coreServices.auditor,
        auth: coreServices.auth,
        catalog: catalogServiceRef,
        config: coreServices.rootConfig,
        discovery: coreServices.discovery,
        httpRouter: coreServices.httpRouter,
        logger: coreServices.logger,
        permissions: coreServices.permissions,
        permissionsRegistry: coreServices.permissionsRegistry,
        userInfo: coreServices.userInfo,
      },
      async init({
        actionsRegistry,
        config,
        httpRouter,
        logger,
        permissionsRegistry,
        ...services
      }) {
        permissionsRegistry.addPermissions(appLogsPermissions);
        const router = express.Router();
        router.get('/health', (_req, res) => {
          res.json({ status: 'ok' });
        });
        httpRouter.use(router);
        httpRouter.addAuthPolicy({ path: '/health', allow: 'unauthenticated' });

        let settings: AppLogsSettings;
        try {
          settings = readAppLogsConfig(config);
        } catch (error) {
          logger.error(
            `The get-app-logs action is not registered: ${
              error instanceof Error ? error.message : 'invalid configuration'
            }. Fix the appLogs block of the app configuration.`,
          );
          return;
        }
        if (!settings.app.kubernetesNamespace) {
          logger.info(
            'appLogs.app.kubernetesNamespace is not set, so get-app-logs cannot say whether an app runs.',
          );
        }
        registerAppLogsAction(actionsRegistry, {
          ...services,
          logger,
          settings,
          permissionsEnabled:
            config.getOptionalBoolean('permission.enabled') ?? false,
          loki: new LokiClient(settings, globalThis.fetch, logger),
          fetch: globalThis.fetch,
          now: () => Date.now(),
        });
      },
    });
  },
});
