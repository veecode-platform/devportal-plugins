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
        registerListAppSecretsAction(actionsRegistry, {
          ...deps,
          permissions,
          permissionsEnabled:
            config.getOptionalBoolean('permission.enabled') ?? false,
        });
      },
    });
  },
});
