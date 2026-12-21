import {
  createServiceFactory,
  type BackendFeature,
} from '@backstage/backend-plugin-api';
import { actionsRegistryServiceRef } from '@backstage/backend-plugin-api/alpha';
import { mockServices, startTestBackend } from '@backstage/backend-test-utils';
import { catalogServiceRef } from '@backstage/plugin-catalog-node';
import { catalogServiceMock } from '@backstage/plugin-catalog-node/testUtils';
import { scaffolderActionsExtensionPoint } from '@backstage/plugin-scaffolder-node';
import { ENSURE_APP_LOGIN_CLIENT_ACTION_ID } from './actions/ensureAppLoginClient';
import { REGISTER_APP_SECRET_ACTION_ID } from './actions/registerAppSecret';
import { LIST_APP_SECRETS_ACTION_NAME } from './actions/listAppSecrets';
import { exampleSettings } from './fixtures';
import { scaffolderModuleAwsAppSecrets } from './module';

describe('scaffolderModuleAwsAppSecrets', () => {
  it('registers the two scaffolder actions and the actions-registry action with the configured settings', async () => {
    const scaffolderActions = { addActions: jest.fn() };
    const actionsRegistry = { register: jest.fn() };
    const features: BackendFeature[] = [
      scaffolderModuleAwsAppSecrets,
      mockServices.rootConfig.factory({
        data: { appSecrets: exampleSettings },
      }),
      createServiceFactory({
        service: actionsRegistryServiceRef,
        deps: {},
        factory: () => actionsRegistry,
      }),
      createServiceFactory({
        service: catalogServiceRef,
        deps: {},
        factory: () => catalogServiceMock(),
      }),
    ];

    await startTestBackend({
      extensionPoints: [[scaffolderActionsExtensionPoint, scaffolderActions]],
      features,
    });

    expect(scaffolderActions.addActions).toHaveBeenCalledWith(
      expect.objectContaining({ id: REGISTER_APP_SECRET_ACTION_ID }),
      expect.objectContaining({ id: ENSURE_APP_LOGIN_CLIENT_ACTION_ID }),
    );
    expect(actionsRegistry.register).toHaveBeenCalledWith(
      expect.objectContaining({ name: LIST_APP_SECRETS_ACTION_NAME }),
    );
  });

  it.each([
    ['missing', {}, 'appSecrets is not configured'],
    [
      'invalid',
      { appSecrets: { ...exampleSettings, writerRoleArn: 'not-an-arn' } },
      'appSecrets.writerRoleArn must be an IAM role ARN',
    ],
  ])(
    'logs the reason and registers nothing when appSecrets is %s, without stopping the backend',
    async (_case, data, reason) => {
      const scaffolderActions = { addActions: jest.fn() };
      const actionsRegistry = { register: jest.fn() };
      const logger = mockServices.logger.mock();
      const features: BackendFeature[] = [
        scaffolderModuleAwsAppSecrets,
        mockServices.rootConfig.factory({ data }),
        logger.factory,
        createServiceFactory({
          service: actionsRegistryServiceRef,
          deps: {},
          factory: () => actionsRegistry,
        }),
        createServiceFactory({
          service: catalogServiceRef,
          deps: {},
          factory: () => catalogServiceMock(),
        }),
      ];

      await expect(
        startTestBackend({
          extensionPoints: [
            [scaffolderActionsExtensionPoint, scaffolderActions],
          ],
          features,
        }),
      ).resolves.toBeDefined();

      expect(scaffolderActions.addActions).not.toHaveBeenCalled();
      expect(actionsRegistry.register).not.toHaveBeenCalled();
      expect(logger.error).toHaveBeenCalledWith(
        expect.stringContaining(reason),
      );
      expect(logger.error).toHaveBeenCalledWith(
        expect.stringContaining(
          'The aws-app-secrets actions are not registered',
        ),
      );
    },
  );
});
