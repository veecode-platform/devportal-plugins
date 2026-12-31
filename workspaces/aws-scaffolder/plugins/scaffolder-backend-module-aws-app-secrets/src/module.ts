import { actionsRegistryServiceRef } from '@backstage/backend-plugin-api/alpha';
import {
  coreServices,
  createBackendModule,
} from '@backstage/backend-plugin-api';
import type { Config } from '@backstage/config';
import { catalogServiceRef } from '@backstage/plugin-catalog-node';
import { scaffolderActionsExtensionPoint } from '@backstage/plugin-scaffolder-node';
import { randomBytes } from 'node:crypto';
import {
  createEnsureAppLoginClientAction,
  ENSURE_APP_LOGIN_CLIENT_ACTION_ID,
} from './actions/ensureAppLoginClient';
import { registerListAppSecretsAction } from './actions/listAppSecrets';
import { createRegisterAppSecretAction } from './actions/registerAppSecret';
import { readAppSecretsConfig, type AppSecretsSettings } from './config';
import { appSecretsPermissions } from './permissions';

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
        logger: coreServices.logger,
        auth: coreServices.auth,
        userInfo: coreServices.userInfo,
        urlReader: coreServices.urlReader,
        catalog: catalogServiceRef,
        scaffolderActions: scaffolderActionsExtensionPoint,
        actionsRegistry: actionsRegistryServiceRef,
        permissions: coreServices.permissions,
        permissionsRegistry: coreServices.permissionsRegistry,
      },
      async init({
        config,
        logger,
        auth,
        userInfo,
        urlReader,
        catalog,
        scaffolderActions,
        actionsRegistry,
        permissions,
        permissionsRegistry,
      }) {
        permissionsRegistry.addPermissions(appSecretsPermissions);
        const deps = {
          settings: readSettings(config),
          auth,
          catalog,
          userInfo,
          urlReader,
          now: () => new Date(),
          randomBytes,
        };
        const { login } = deps.settings;
        if (login && !login.identityProviders) {
          logger.warn(
            `appSecrets.login.identityProviders is not configured: the action ${ENSURE_APP_LOGIN_CLIENT_ACTION_ID} refuses to run`,
          );
        }
        scaffolderActions.addActions(
          createRegisterAppSecretAction(deps),
          createEnsureAppLoginClientAction(deps),
        );
        const permissionsEnabled =
          config.getOptionalBoolean('permission.enabled') ?? false;
        if (deps.settings.listAll && !permissionsEnabled) {
          logger.warn(
            "appSecrets.listAll is true, but permission.enabled is not true, so aws-app-secrets.list.all is not checked and only the app owner can list an app's secrets. Set permission.enabled to true to use the key.",
          );
        }
        registerListAppSecretsAction(actionsRegistry, {
          ...deps,
          permissions,
          readAllEnabled: deps.settings.listAll && permissionsEnabled,
        });
      },
    });
  },
});
