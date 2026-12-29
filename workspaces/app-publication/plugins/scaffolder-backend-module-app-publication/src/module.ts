import {
  coreServices,
  createBackendModule,
} from '@backstage/backend-plugin-api';
import { actionsRegistryServiceRef } from '@backstage/backend-plugin-api/alpha';
import { ScmIntegrations } from '@backstage/integration';
import { catalogServiceRef } from '@backstage/plugin-catalog-node';
import { scaffolderActionsExtensionPoint } from '@backstage/plugin-scaffolder-node';
import { registerAppPublicationActions } from './actions/appPublication';
import { createMergeRequestAutoMergeAction } from './actions/mergeRequestAutoMerge';
import { createProjectInitiatorMaintainerAction } from './actions/projectInitiatorMaintainer';
import { registerCommitChecksAction } from './actions/commitChecks';
import {
  type AutoMergeSettings,
  type InitiatorMaintainerSettings,
  type CommitChecksSettings,
  readAppPublicationConfig,
  readAutoMergeConfig,
  readInitiatorMaintainerConfig,
  readCommitChecksConfig,
} from './config';
import { systemClock } from './dependencies';
import { appPublicationPermissions } from './permissions';

/**
 * Registers the two app status actions when `appPublication` is valid. When it is
 * missing or invalid, the module logs the reason and registers neither, so the
 * rest of the scaffolder keeps working. The two template actions and the
 * get-commit-checks action are registered whatever that block says. Each reads
 * only its own block, `appPublication.autoMerge`,
 * `appPublication.initiatorMaintainer` or `appPublication.commitChecks`, and when
 * that is missing or invalid it refuses every request.
 */
export const scaffolderModuleAppPublication = createBackendModule({
  pluginId: 'scaffolder',
  moduleId: 'app-publication',
  register(reg) {
    reg.registerInit({
      deps: {
        config: coreServices.rootConfig,
        auth: coreServices.auth,
        userInfo: coreServices.userInfo,
        catalog: catalogServiceRef,
        actionsRegistry: actionsRegistryServiceRef,
        scaffolderActions: scaffolderActionsExtensionPoint,
        logger: coreServices.logger,
        permissions: coreServices.permissions,
        permissionsRegistry: coreServices.permissionsRegistry,
      },
      async init({
        config,
        auth,
        userInfo,
        catalog,
        actionsRegistry,
        scaffolderActions,
        logger,
        permissions,
        permissionsRegistry,
      }) {
        permissionsRegistry.addPermissions(appPublicationPermissions);
        const permissionsEnabled =
          config.getOptionalBoolean('permission.enabled') ?? false;
        const gitlabIntegrations = ScmIntegrations.fromConfig(config).gitlab;
        let autoMerge: AutoMergeSettings = { allowedProjects: [] };
        try {
          autoMerge = readAutoMergeConfig(config);
        } catch (error) {
          logger.error(
            `The auto-merge template action refuses every request: ${
              error instanceof Error ? error.message : 'invalid configuration'
            }. Fix the appPublication.autoMerge block of the app configuration; the other scaffolder actions are unaffected.`,
          );
        }
        let initiatorMaintainer: InitiatorMaintainerSettings = {
          allowedGroups: [],
        };
        try {
          initiatorMaintainer = readInitiatorMaintainerConfig(config);
        } catch (error) {
          logger.error(
            `The initiator-maintainer template action refuses every request: ${
              error instanceof Error ? error.message : 'invalid configuration'
            }. Fix the appPublication.initiatorMaintainer block of the app configuration; the other scaffolder actions are unaffected.`,
          );
        }
        scaffolderActions.addActions(
          createMergeRequestAutoMergeAction({
            auth,
            gitlabIntegrations,
            autoMerge,
            fetch: globalThis.fetch,
            clock: systemClock,
          }),
          createProjectInitiatorMaintainerAction({
            auth,
            userInfo,
            catalog,
            gitlabIntegrations,
            initiatorMaintainer,
            fetch: globalThis.fetch,
          }),
        );

        let settings;
        try {
          settings = readAppPublicationConfig(config);
        } catch (error) {
          logger.error(
            `The app-publication actions are not registered: ${
              error instanceof Error ? error.message : 'invalid configuration'
            }. Fix the appPublication block of the app configuration; the other scaffolder actions are unaffected.`,
          );
        }
        if (settings !== undefined) {
          if (settings.readAll && !permissionsEnabled) {
            logger.warn(
              'appPublication.readAll is true, but permission.enabled is not true, so app-publication.read.all is not checked and only the app owner can read a publication. Set permission.enabled to true to use the key.',
            );
          }
          registerAppPublicationActions(actionsRegistry, {
            auth,
            catalog,
            userInfo,
            permissions,
            readAllEnabled: settings.readAll && permissionsEnabled,
            logger,
            settings,
            gitlabIntegrations,
            fetch: globalThis.fetch,
            clock: systemClock,
            appBaseUrl: config.getOptionalString('app.baseUrl'),
          });
        }

        let commitChecks: CommitChecksSettings = { allowedGroups: [] };
        try {
          commitChecks = readCommitChecksConfig(config);
        } catch (error) {
          logger.error(
            `The get-commit-checks action refuses every request: ${
              error instanceof Error ? error.message : 'invalid configuration'
            }. Fix the appPublication.commitChecks block of the app configuration; the other scaffolder actions are unaffected.`,
          );
        }
        registerCommitChecksAction(actionsRegistry, {
          auth,
          userInfo,
          catalog,
          gitlabIntegrations,
          commitChecks,
          fetch: globalThis.fetch,
          clock: systemClock,
        });
      },
    });
  },
});
