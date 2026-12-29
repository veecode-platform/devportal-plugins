import {
  coreServices,
  createBackendPlugin,
} from '@backstage/backend-plugin-api';
import { ScmIntegrations } from '@backstage/integration';
import { catalogServiceRef } from '@backstage/plugin-catalog-node';
import { createAuthorizer } from './auth/authorize';
import { createRouter } from './router';
import { GitlabApi } from './service/GitlabApi';
import { reconcileTeardowns } from './service/lifecycleReconciler';
import { KnexTeardownStore } from './service/teardownStore';

export const gitlabPipelinesPlugin = createBackendPlugin({
  pluginId: 'gitlab-pipelines',
  register(env) {
    env.registerInit({
      deps: {
        logger: coreServices.logger,
        config: coreServices.rootConfig,
        httpRouter: coreServices.httpRouter,
        httpAuth: coreServices.httpAuth,
        userInfo: coreServices.userInfo,
        permissions: coreServices.permissions,
        catalog: catalogServiceRef,
        database: coreServices.database,
        scheduler: coreServices.scheduler,
      },
      async init({
        logger,
        config,
        httpRouter,
        httpAuth,
        userInfo,
        permissions,
        catalog,
        database,
        scheduler,
      }) {
        const permissionsEnabled =
          config.getOptionalBoolean('permission.enabled') ?? false;
        const readAll = config.getOptionalBoolean('gitlabPipelines.readAll');
        if (readAll && !permissionsEnabled) {
          logger.warn(
            'gitlabPipelines.readAll is true but has no effect, because permission.enabled is not: only the owner of an entity reads its pipelines',
          );
        } else if (readAll === undefined && permissionsEnabled) {
          logger.info(
            'gitlabPipelines.readAll is not set, so the permission gitlab.pipeline.read.all has no effect: only the owner of an entity reads its pipelines',
          );
        }
        const { authorize, authorizeRead } = createAuthorizer({
          httpAuth,
          userInfo,
          permissions,
          catalog,
          integrations: ScmIntegrations.fromConfig(config),
          permissionsEnabled,
          readAll: readAll ?? false,
        });
        const gitlab = GitlabApi.fromConfig(config);

        const lifecycleEnabled =
          config.getOptionalBoolean('gitlabPipelines.lifecycle.enabled') ??
          false;
        const teardownJobName =
          config.getOptionalString(
            'gitlabPipelines.lifecycle.teardownJobName',
          ) ?? 'destroy';
        const catalogFile =
          config.getOptionalString('gitlabPipelines.lifecycle.catalogFile') ??
          'catalog-info.yaml';
        const deployJobName =
          config.getOptionalString('gitlabPipelines.lifecycle.deployJobName') ??
          'deploy';
        const reconcileIntervalSeconds =
          config.getOptionalNumber(
            'gitlabPipelines.lifecycle.reconcileIntervalSeconds',
          ) ?? 60;

        const teardownStore = lifecycleEnabled
          ? await KnexTeardownStore.create(await database.getClient())
          : undefined;

        httpRouter.use(
          createRouter({
            logger,
            authorize,
            authorizeRead,
            gitlab,
            teardownStore,
            lifecycle: lifecycleEnabled ? { teardownJobName } : undefined,
          }),
        );
        // Only the permission-integration well-known path is unauthenticated; every entity route authenticates itself.
        httpRouter.addAuthPolicy({
          path: '/.well-known/backstage/permissions/metadata',
          allow: 'unauthenticated',
        });

        if (teardownStore) {
          await scheduler.scheduleTask({
            id: 'gitlab-pipelines-lifecycle-reconciler',
            frequency: { seconds: reconcileIntervalSeconds },
            timeout: { seconds: Math.max(reconcileIntervalSeconds, 30) },
            fn: () =>
              reconcileTeardowns({
                logger,
                gitlab,
                store: teardownStore,
                config: { catalogFile, deployJobName },
              }),
          });
        }
      },
    });
  },
});
