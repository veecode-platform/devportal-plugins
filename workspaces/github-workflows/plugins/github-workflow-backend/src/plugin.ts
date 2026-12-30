import {
  coreServices,
  createBackendPlugin,
} from '@backstage/backend-plugin-api';
import { catalogServiceRef } from '@backstage/plugin-catalog-node';
import { githubWorkflowsPermissions } from '@veecode-platform/github-workflows-common/permissions';
import { createAuthorizer } from './auth/authorize';
import { createRouter } from './router';
import { githubWorkflowsServiceRef } from './services';

/**
 * githubWorkflowBackendPlugin backend plugin
 *
 * @public
 */
export const githubWorkflowBackendPlugin = createBackendPlugin({
  pluginId: 'github-workflow-backend',
  register(env) {
    env.registerInit({
      deps: {
        httpAuth: coreServices.httpAuth,
        httpRouter: coreServices.httpRouter,
        logger: coreServices.logger,
        permissions: coreServices.permissions,
        permissionsRegistry: coreServices.permissionsRegistry,
        catalog: catalogServiceRef,
        githubWorkflowsService: githubWorkflowsServiceRef,
      },
      async init({
        httpAuth,
        httpRouter,
        logger,
        permissions,
        permissionsRegistry,
        catalog,
        githubWorkflowsService,
      }) {
        logger.info('Initializing GitHub Workflows backend plugin...');

        permissionsRegistry.addPermissions(githubWorkflowsPermissions);

        const router = await createRouter({
          authorize: createAuthorizer({ httpAuth, permissions, catalog }),
          githubWorkflowsService,
        });

        logger.info('GitHub Workflows router created, registering routes...');
        httpRouter.use(router);
        logger.info('GitHub Workflows backend plugin initialized successfully');
      },
    });
  },
});
