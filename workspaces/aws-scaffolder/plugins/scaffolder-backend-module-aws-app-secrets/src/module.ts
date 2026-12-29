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
import { appSecretsPermissions } from './permissions';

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
        permissions: coreServices.permissions,
        permissionsRegistry: coreServices.permissionsRegistry,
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
        permissions,
        permissionsRegistry,
        logger,
      }) {
        permissionsRegistry.addPermissions(appSecretsPermissions);
        const deps = {
          settings: readAppSecretsConfig(config),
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
