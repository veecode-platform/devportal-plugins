import { actionsRegistryServiceRef } from '@backstage/backend-plugin-api/alpha';
import {
  coreServices,
  createBackendModule,
} from '@backstage/backend-plugin-api';
import { catalogServiceRef } from '@backstage/plugin-catalog-node';
import { scaffolderActionsExtensionPoint } from '@backstage/plugin-scaffolder-node';
import { randomBytes } from 'node:crypto';
import { createEnsureAppLoginClientAction } from './actions/ensureAppLoginClient';
import { registerListAppSecretsAction } from './actions/listAppSecrets';
import { createRegisterAppSecretAction } from './actions/registerAppSecret';
import { readAppSecretsConfig } from './config';

/**
 * Registers the two scaffolder actions and the actions-registry action when
 * `appSecrets` is valid. When it is missing or invalid, the module logs the
 * reason and registers nothing, so the rest of the portal keeps starting: a
 * portal that turns the module on without its block must not lose every other
 * plugin with it.
 */
export const scaffolderModuleAwsAppSecrets = createBackendModule({
  pluginId: 'scaffolder',
  moduleId: 'aws-app-secrets',
  register(reg) {
    reg.registerInit({
      deps: {
        config: coreServices.rootConfig,
        auth: coreServices.auth,
        userInfo: coreServices.userInfo,
        urlReader: coreServices.urlReader,
        catalog: catalogServiceRef,
        scaffolderActions: scaffolderActionsExtensionPoint,
        actionsRegistry: actionsRegistryServiceRef,
        logger: coreServices.logger,
      },
      async init({
        config,
        auth,
        userInfo,
        urlReader,
        catalog,
        scaffolderActions,
        actionsRegistry,
        logger,
      }) {
        let settings;
        try {
          settings = readAppSecretsConfig(config);
        } catch (error) {
          logger.error(
            `The aws-app-secrets actions are not registered: ${
              error instanceof Error ? error.message : 'invalid configuration'
            }. Fix the appSecrets block of the app configuration; the other scaffolder actions are unaffected.`,
          );
          return;
        }
        const deps = {
          settings,
          auth,
          catalog,
          userInfo,
          urlReader,
          now: () => new Date(),
          randomBytes,
        };
        scaffolderActions.addActions(
          createRegisterAppSecretAction(deps),
          createEnsureAppLoginClientAction(deps),
        );
        registerListAppSecretsAction(actionsRegistry, deps);
      },
    });
  },
});
