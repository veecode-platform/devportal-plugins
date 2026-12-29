import {
  coreServices,
  createBackendPlugin,
  createServiceFactory,
  type BackendFeature,
  type PermissionsRegistryService,
} from '@backstage/backend-plugin-api';
import { actionsRegistryServiceRef } from '@backstage/backend-plugin-api/alpha';
import { mockServices, startTestBackend } from '@backstage/backend-test-utils';
import { catalogServiceRef } from '@backstage/plugin-catalog-node';
import { catalogServiceMock } from '@backstage/plugin-catalog-node/testUtils';
import { scaffolderActionsExtensionPoint } from '@backstage/plugin-scaffolder-node';
import { scaffolderModuleAppPublication } from './module';

const integrations = {
  gitlab: [
    {
      host: 'gitlab.example.com',
      apiBaseUrl: 'https://gitlab.example.com/api/v4',
      token: 'example-token',
    },
  ],
};

/** The scaffolder's template actions: what the module adds to them is recorded here. */
const scaffolder = { addActions: jest.fn() };

beforeEach(() => {
  scaffolder.addActions.mockClear();
});

/** A logger the framework accepts: the error calls are recorded, and child loggers are this one. */
interface FakeLogger {
  error: jest.Mock;
  warn: jest.Mock;
  info: jest.Mock;
  debug: jest.Mock;
  child: jest.Mock;
}

function fakeLogger(): FakeLogger {
  const logger: FakeLogger = {
    error: jest.fn(),
    warn: jest.fn(),
    info: jest.fn(),
    debug: jest.fn(),
    child: jest.fn(() => logger),
  };
  return logger;
}

function featuresWith(
  appPublication: Record<string, unknown> | undefined,
  actionsRegistry: { register: jest.Mock },
  logger?: ReturnType<typeof fakeLogger>,
  root: Record<string, unknown> = {},
): BackendFeature[] {
  return [
    createBackendPlugin({
      pluginId: 'scaffolder',
      register(env) {
        env.registerExtensionPoint(scaffolderActionsExtensionPoint, scaffolder);
        env.registerInit({
          deps: {},
          async init() {},
        });
      },
    }),
    scaffolderModuleAppPublication,
    mockServices.rootConfig.factory({
      data: {
        ...(appPublication === undefined
          ? {}
          : { appPublication: appPublication as never }),
        integrations,
        ...root,
      },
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
    ...(logger === undefined
      ? []
      : [
          createServiceFactory({
            service: coreServices.logger,
            deps: {},
            factory: () => logger as never,
          }),
        ]),
  ];
}

describe('scaffolderModuleAppPublication', () => {
  it('registers the three actions in the actions registry, read-only and idempotent', async () => {
    const actionsRegistry = { register: jest.fn() };

    await startTestBackend({
      features: featuresWith(
        { projectPathPrefix: 'example-org' },
        actionsRegistry,
      ),
    });

    const names = actionsRegistry.register.mock.calls.map(call => call[0].name);
    expect(names).toEqual([
      'get-app-status',
      'wait-for-app-publication',
      'get-commit-checks',
    ]);
    for (const call of actionsRegistry.register.mock.calls) {
      expect(call[0].attributes).toEqual({ readOnly: true, idempotent: true });
    }
  });

  it('registers the read-all permission with the permissions registry', async () => {
    const actionsRegistry = { register: jest.fn() };
    const permissionsRegistry = { addPermissions: jest.fn() };

    await startTestBackend({
      features: [
        ...featuresWith({ projectPathPrefix: 'example-org' }, actionsRegistry),
        createServiceFactory({
          service: coreServices.permissionsRegistry,
          deps: {},
          factory: () =>
            permissionsRegistry as unknown as PermissionsRegistryService,
        }),
      ],
    });

    expect(permissionsRegistry.addPermissions).toHaveBeenCalledWith([
      expect.objectContaining({ name: 'app-publication.read.all' }),
    ]);
  });

  it('adds the auto-merge template action, which is not an actions-registry action', async () => {
    const actionsRegistry = { register: jest.fn() };

    await startTestBackend({
      features: featuresWith(
        { projectPathPrefix: 'example-org' },
        actionsRegistry,
      ),
    });

    expect(scaffolder.addActions).toHaveBeenCalledTimes(1);
    expect(scaffolder.addActions.mock.calls[0][0].id).toBe(
      'gitlab:merge-request:auto-merge',
    );
    const names = actionsRegistry.register.mock.calls.map(call => call[0].name);
    expect(names).not.toContain('gitlab:merge-request:auto-merge');
  });

  it('adds the initiator-maintainer template action beside auto-merge, outside the actions registry', async () => {
    const actionsRegistry = { register: jest.fn() };

    await startTestBackend({
      features: featuresWith(
        { projectPathPrefix: 'example-org' },
        actionsRegistry,
      ),
    });

    expect(scaffolder.addActions).toHaveBeenCalledTimes(1);
    expect(
      scaffolder.addActions.mock.calls[0].map(
        (action: { id: string }) => action.id,
      ),
    ).toEqual([
      'gitlab:merge-request:auto-merge',
      'gitlab:project:add-initiator-as-maintainer',
    ]);
    const names = actionsRegistry.register.mock.calls.map(call => call[0].name);
    expect(names).not.toContain('gitlab:project:add-initiator-as-maintainer');
  });

  it('logs why an invalid initiator-maintainer block is refused, and keeps every other action', async () => {
    const actionsRegistry = { register: jest.fn() };
    const logger = fakeLogger();

    await startTestBackend({
      features: featuresWith(
        {
          projectPathPrefix: 'example-org',
          initiatorMaintainer: { allowedGroups: ['/example-org'] },
        },
        actionsRegistry,
        logger,
      ),
    });

    expect(logger.error).toHaveBeenCalledWith(
      expect.stringContaining(
        'appPublication.initiatorMaintainer.allowedGroups.0',
      ),
    );
    expect(scaffolder.addActions.mock.calls[0]).toHaveLength(2);
    expect(actionsRegistry.register).toHaveBeenCalledTimes(3);
  });

  it('keeps both status actions registered when the auto-merge block is set', async () => {
    const actionsRegistry = { register: jest.fn() };

    await startTestBackend({
      features: featuresWith(
        {
          projectPathPrefix: 'example-org',
          autoMerge: { allowedProjects: ['example-org/example-app'] },
        },
        actionsRegistry,
      ),
    });

    const names = actionsRegistry.register.mock.calls.map(call => call[0].name);
    expect(names).toEqual([
      'get-app-status',
      'wait-for-app-publication',
      'get-commit-checks',
    ]);
  });

  it('logs why an invalid auto-merge block is refused, and keeps the status actions', async () => {
    const actionsRegistry = { register: jest.fn() };
    const logger = fakeLogger();

    await startTestBackend({
      features: featuresWith(
        {
          projectPathPrefix: 'example-org',
          autoMerge: { allowedProjects: ['example-app'] },
        },
        actionsRegistry,
        logger,
      ),
    });

    expect(logger.error).toHaveBeenCalledWith(
      expect.stringContaining('appPublication.autoMerge.allowedProjects.0'),
    );
    expect(actionsRegistry.register).toHaveBeenCalledTimes(3);
    expect(scaffolder.addActions).toHaveBeenCalledTimes(1);
  });

  it('adds the auto-merge template action even when the app publication block is invalid', async () => {
    const actionsRegistry = { register: jest.fn() };

    await startTestBackend({
      features: featuresWith({ deployJobName: 'deploy' }, actionsRegistry),
    });

    expect(scaffolder.addActions).toHaveBeenCalledTimes(1);
    expect(scaffolder.addActions.mock.calls[0][0].id).toBe(
      'gitlab:merge-request:auto-merge',
    );
    expect(
      actionsRegistry.register.mock.calls.map(call => call[0].name),
    ).toEqual(['get-commit-checks']);
  });

  it('starts without the app status actions when the required prefix is missing, and logs why', async () => {
    const actionsRegistry = { register: jest.fn() };
    const logger = fakeLogger();

    await expect(
      startTestBackend({
        features: featuresWith(
          { deployJobName: 'deploy' },
          actionsRegistry,
          logger,
        ),
      }),
    ).resolves.toBeDefined();

    expect(
      actionsRegistry.register.mock.calls.map(call => call[0].name),
    ).toEqual(['get-commit-checks']);
    expect(logger.error).toHaveBeenCalledWith(
      expect.stringContaining('projectPathPrefix'),
    );
  });

  it('starts without the app status actions when the block is absent altogether', async () => {
    const actionsRegistry = { register: jest.fn() };
    const logger = fakeLogger();

    await expect(
      startTestBackend({
        features: featuresWith(undefined, actionsRegistry, logger),
      }),
    ).resolves.toBeDefined();

    expect(
      actionsRegistry.register.mock.calls.map(call => call[0].name),
    ).toEqual(['get-commit-checks']);
    expect(logger.error).toHaveBeenCalled();
  });

  it('logs why an invalid commit-checks block is refused, and keeps every action registered', async () => {
    const actionsRegistry = { register: jest.fn() };
    const logger = fakeLogger();

    await startTestBackend({
      features: featuresWith(
        {
          projectPathPrefix: 'example-org',
          commitChecks: { allowedGroups: ['example-org/'] },
        },
        actionsRegistry,
        logger,
      ),
    });

    expect(logger.error).toHaveBeenCalledWith(
      expect.stringContaining('appPublication.commitChecks.allowedGroups.0'),
    );
    expect(actionsRegistry.register).toHaveBeenCalledTimes(3);
  });

  it('warns once at startup when appPublication.readAll is on without permission.enabled, naming both keys', async () => {
    const actionsRegistry = { register: jest.fn() };
    const logger = fakeLogger();

    await startTestBackend({
      features: featuresWith(
        { projectPathPrefix: 'example-org', readAll: true },
        actionsRegistry,
        logger,
      ),
    });

    expect(logger.warn).toHaveBeenCalledTimes(1);
    const message = logger.warn.mock.calls[0][0] as string;
    expect(message).toContain('appPublication.readAll');
    expect(message).toContain('permission.enabled');
  });

  it('does not warn when appPublication.readAll and permission.enabled are both on', async () => {
    const actionsRegistry = { register: jest.fn() };
    const logger = fakeLogger();

    await startTestBackend({
      features: featuresWith(
        { projectPathPrefix: 'example-org', readAll: true },
        actionsRegistry,
        logger,
        { permission: { enabled: true } },
      ),
    });

    expect(logger.warn).not.toHaveBeenCalled();
  });

  it('does not warn when appPublication.readAll is off, whatever permission.enabled says', async () => {
    const actionsRegistry = { register: jest.fn() };
    const logger = fakeLogger();

    await startTestBackend({
      features: featuresWith(
        { projectPathPrefix: 'example-org' },
        actionsRegistry,
        logger,
        { permission: { enabled: true } },
      ),
    });

    expect(logger.warn).not.toHaveBeenCalled();
  });
});
