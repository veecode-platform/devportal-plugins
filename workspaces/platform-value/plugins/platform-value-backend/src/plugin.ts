import {
  coreServices,
  createBackendPlugin,
} from '@backstage/backend-plugin-api';
import { catalogServiceRef } from '@backstage/plugin-catalog-node';
import { platformValuePermissions } from '@veecode-platform/backstage-plugin-platform-value-common';
import { readPlatformValueConfig } from './config';
import { CatalogExcludedUsers } from './collectors/ExcludedUsersResolver';
import { HttpQueryCollector } from './collectors/HttpQueryCollector';
import { ScaffolderRunCollector } from './collectors/ScaffolderRunCollector';
import { createRouter } from './router';
import { PlatformValueService } from './service/PlatformValueService';
import { DatabaseStore } from './store/DatabaseStore';

const COLLECT_TASK_ID = 'platform-value:collect';

/**
 * platformValuePlugin backend plugin
 *
 * @public
 */
export const platformValuePlugin = createBackendPlugin({
  pluginId: 'platform-value',
  register(env) {
    env.registerInit({
      deps: {
        logger: coreServices.logger,
        rootConfig: coreServices.rootConfig,
        database: coreServices.database,
        scheduler: coreServices.scheduler,
        auth: coreServices.auth,
        discovery: coreServices.discovery,
        httpAuth: coreServices.httpAuth,
        httpRouter: coreServices.httpRouter,
        permissions: coreServices.permissions,
        permissionsRegistry: coreServices.permissionsRegistry,
        catalog: catalogServiceRef,
      },
      async init({
        logger,
        rootConfig,
        database,
        scheduler,
        auth,
        discovery,
        httpAuth,
        httpRouter,
        permissions,
        permissionsRegistry,
        catalog,
      }) {
        permissionsRegistry.addPermissions(platformValuePermissions);

        const config = readPlatformValueConfig(rootConfig);
        const store = await DatabaseStore.create({
          database,
          timeZone: config.timeZone,
        });
        const service = new PlatformValueService({
          store,
          config,
          runCollector: new ScaffolderRunCollector({
            auth,
            discovery,
            catalog,
            logger,
            timeZone: config.timeZone,
          }),
          queryCollector: new HttpQueryCollector({
            sources: config.sources,
            timeZone: config.timeZone,
            logger,
          }),
          excludedUsers: new CatalogExcludedUsers({
            auth,
            catalog,
            excludedUsers: config.excludedUsers,
            excludedGroups: config.excludedGroups,
          }),
          logger,
          trigger: () => scheduler.triggerTask(COLLECT_TASK_ID),
        });

        await scheduler.scheduleTask({
          ...config.schedule,
          id: COLLECT_TASK_ID,
          fn: signal => service.collect(signal),
        });

        httpRouter.use(
          await createRouter({ httpAuth, permissions, service, logger }),
        );
        httpRouter.addAuthPolicy({
          path: '/health',
          allow: 'unauthenticated',
        });
      },
    });
  },
});
