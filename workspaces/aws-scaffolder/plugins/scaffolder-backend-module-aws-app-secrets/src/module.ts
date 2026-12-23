import { actionsRegistryServiceRef } from '@backstage/backend-plugin-api/alpha';
import {
  coreServices,
  createBackendModule,
} from '@backstage/backend-plugin-api';
import type { Config } from '@backstage/config';
import { catalogServiceRef } from '@backstage/plugin-catalog-node';
import { scaffolderActionsExtensionPoint } from '@backstage/plugin-scaffolder-node';
import { randomBytes } from 'node:crypto';
import { createEnsureAppLoginClientAction } from './actions/ensureAppLoginClient';
import { registerListAppSecretsAction } from './actions/listAppSecrets';
import { createRegisterAppSecretAction } from './actions/registerAppSecret';
import { readAppSecretsConfig, type AppSecretsSettings } from './config';

function readSettings(config: Config): AppSecretsSettings {
  try {
    return readAppSecretsConfig(config);
  } catch (error) {
    throw new Error(
      `${
        error instanceof Error ? error.message : 'appSecrets is invalid'
      }. Set the appSecrets block of the app configuration (required: region, writerRoleArn, pathPattern, environments, reservedNames, reservedPrefixes) or disable the aws-app-secrets plugin.`,
    );
  }
}

/**
 * Registers the two scaffolder actions and the actions-registry action. A
 * missing or invalid `appSecrets` stops the start of the backend, as in the
 * 3.x line: the portal does not become ready and the log says what to set.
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
      },
      async init({
        config,
        auth,
        userInfo,
        urlReader,
        catalog,
        scaffolderActions,
        actionsRegistry,
      }) {
        const deps = {
          settings: readSettings(config),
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
