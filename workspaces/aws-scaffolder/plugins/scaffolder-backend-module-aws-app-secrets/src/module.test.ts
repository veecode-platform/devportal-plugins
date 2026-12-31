import {
  coreServices,
  createServiceFactory,
  type BackendFeature,
  type PermissionsRegistryService,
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
    'stops the backend when appSecrets is %s, and says what to set or disable',
    async (_case, data, reason) => {
      const start = startTestBackend({
        extensionPoints: [
          [scaffolderActionsExtensionPoint, { addActions: jest.fn() }],
        ],
        features: [
          scaffolderModuleAwsAppSecrets,
          mockServices.rootConfig.factory({ data }),
          createServiceFactory({
            service: actionsRegistryServiceRef,
            deps: {},
            factory: () => ({ register: jest.fn() }),
          }),
          createServiceFactory({
            service: catalogServiceRef,
            deps: {},
            factory: () => catalogServiceMock(),
          }),
        ],
      });

      const message = await start.then(
        () => 'started',
        error => String(error),
      );
      expect(message).toContain(reason);
      expect(message).toContain('disable the aws-app-secrets plugin');
    },
  );

  it('registers the list permission with the permissions registry', async () => {
    const permissionsRegistry = { addPermissions: jest.fn() };
    const features: BackendFeature[] = [
      scaffolderModuleAwsAppSecrets,
      mockServices.rootConfig.factory({
        data: { appSecrets: exampleSettings },
      }),
      createServiceFactory({
        service: coreServices.permissionsRegistry,
        deps: {},
        factory: () =>
          permissionsRegistry as unknown as PermissionsRegistryService,
      }),
      createServiceFactory({
        service: actionsRegistryServiceRef,
        deps: {},
        factory: () => ({ register: jest.fn() }),
      }),
      createServiceFactory({
        service: catalogServiceRef,
        deps: {},
        factory: () => catalogServiceMock(),
      }),
    ];

    await startTestBackend({
      extensionPoints: [
        [scaffolderActionsExtensionPoint, { addActions: jest.fn() }],
      ],
      features,
    });

    expect(permissionsRegistry.addPermissions).toHaveBeenCalledWith([
      expect.objectContaining({ name: 'aws-app-secrets.list.all' }),
    ]);
  });

  it('warns once at startup when appSecrets.listAll is on without permission.enabled, naming both keys', async () => {
    const logger = {
      info: jest.fn(),
      warn: jest.fn(),
      error: jest.fn(),
      debug: jest.fn(),
      child: jest.fn(),
    };

    await startTestBackend({
      extensionPoints: [
        [scaffolderActionsExtensionPoint, { addActions: jest.fn() }],
      ],
      features: startupFeatures(
        { ...exampleSettings, listAll: true },
        {},
        logger,
      ),
    });

    expect(logger.warn).toHaveBeenCalledTimes(1);
    const message = logger.warn.mock.calls[0][0] as string;
    expect(message).toContain('appSecrets.listAll');
    expect(message).toContain('permission.enabled');
  });

  it('does not warn when appSecrets.listAll and permission.enabled are both on', async () => {
    const logger = {
      info: jest.fn(),
      warn: jest.fn(),
      error: jest.fn(),
      debug: jest.fn(),
      child: jest.fn(),
    };

    await startTestBackend({
      extensionPoints: [
        [scaffolderActionsExtensionPoint, { addActions: jest.fn() }],
      ],
      features: startupFeatures(
        { ...exampleSettings, listAll: true },
        { permission: { enabled: true } },
        logger,
      ),
    });

    expect(logger.warn).not.toHaveBeenCalled();
  });
});

function startupFeatures(
  appSecrets: Record<string, unknown>,
  root: Record<string, unknown>,
  logger: {
    info: jest.Mock;
    warn: jest.Mock;
    error: jest.Mock;
    debug: jest.Mock;
    child: jest.Mock;
  },
): BackendFeature[] {
  return [
    scaffolderModuleAwsAppSecrets,
    mockServices.rootConfig.factory({
      data: { appSecrets, ...root } as never,
    }),
    createServiceFactory({
      service: coreServices.logger,
      deps: {},
      factory: () => logger as never,
    }),
    createServiceFactory({
      service: actionsRegistryServiceRef,
      deps: {},
      factory: () => ({ register: jest.fn() }),
    }),
    createServiceFactory({
      service: catalogServiceRef,
      deps: {},
      factory: () => catalogServiceMock(),
    }),
    createServiceFactory({
      service: coreServices.permissionsRegistry,
      deps: {},
      factory: () => ({ addPermissions: jest.fn() } as never),
    }),
  ];
}
