import { createServiceFactory } from '@backstage/backend-plugin-api';
import { actionsRegistryServiceRef } from '@backstage/backend-plugin-api/alpha';
import {
  mockCredentials,
  mockServices,
  startTestBackend,
} from '@backstage/backend-test-utils';
import { ConfigReader } from '@backstage/config';
import { catalogServiceRef } from '@backstage/plugin-catalog-node';
import { catalogServiceMock } from '@backstage/plugin-catalog-node/testUtils';
import { scaffolderActionsExtensionPoint } from '@backstage/plugin-scaffolder-node';
import { createMockActionContext } from '@backstage/plugin-scaffolder-node-test-utils';
import { createEnsureAppLoginClientAction } from './actions/ensureAppLoginClient';
import { createRegisterAppSecretAction } from './actions/registerAppSecret';
import { readAppSecretsConfig } from './config';
import {
  exampleAppRef,
  exampleComponent,
  exampleSettings,
  exampleUserRef,
  fakeWorld,
} from './fixtures';
import { scaffolderModuleAwsAppSecrets } from './module';

const mockStsSend = jest.fn();
const mockSecretsSend = jest.fn();
const mockCognitoSend = jest.fn();

jest.mock('@aws-sdk/client-sts', () => ({
  ...jest.requireActual('@aws-sdk/client-sts'),
  STSClient: jest.fn(() => ({ send: mockStsSend })),
}));

jest.mock('@aws-sdk/client-secrets-manager', () => ({
  ...jest.requireActual('@aws-sdk/client-secrets-manager'),
  SecretsManagerClient: jest.fn(() => ({ send: mockSecretsSend })),
}));

jest.mock('@aws-sdk/client-cognito-identity-provider', () => ({
  ...jest.requireActual('@aws-sdk/client-cognito-identity-provider'),
  CognitoIdentityProviderClient: jest.fn(() => ({ send: mockCognitoSend })),
}));

const { login: _, ...configWithoutLogin } = exampleSettings;
const loginWithoutProviders = {
  userPoolId: 'us-east-1_ExamplePool',
  appUrlPattern: 'https://{app}.example.test',
};
const exampleDeclarationUrl =
  'https://git.example.com/example-org/example-app/blob/main/apps/example-component/config/dev.yaml';

function depsWithoutProviders() {
  const world = fakeWorld({
    components: [exampleComponent('example-component')],
    files: { [exampleDeclarationUrl]: 'secrets:\n  - DATABASE_PASSWORD\n' },
  });
  return {
    ...world.deps,
    settings: readAppSecretsConfig(
      new ConfigReader({
        appSecrets: { ...configWithoutLogin, login: loginWithoutProviders },
      }),
    ),
  };
}

beforeEach(() => {
  mockStsSend.mockReset();
  mockSecretsSend.mockReset();
  mockCognitoSend.mockReset();
  mockStsSend.mockResolvedValue({
    Credentials: {
      AccessKeyId: 'example-access-key-id',
      SecretAccessKey: 'example-secret-access-key',
      SessionToken: 'example-session-token',
    },
  });
  mockSecretsSend.mockResolvedValue({ VersionId: 'example-version-id' });
});

describe('appSecrets.login without identityProviders', () => {
  it('makes the login client action refuse to run and name the key, before any AWS call', async () => {
    const action = createEnsureAppLoginClientAction(depsWithoutProviders());

    await expect(
      action.handler({
        ...createMockActionContext(),
        input: { app: exampleAppRef, environment: 'dev' },
        getInitiatorCredentials: async () =>
          mockCredentials.user(exampleUserRef),
      } as unknown as Parameters<typeof action.handler>[0]),
    ).rejects.toThrow(
      'appSecrets.login.identityProviders is not configured: list the identity providers of the user pool that app login clients sign in through',
    );

    expect(mockStsSend).not.toHaveBeenCalled();
    expect(mockCognitoSend).not.toHaveBeenCalled();
  });

  it('leaves the register action working', async () => {
    const action = createRegisterAppSecretAction(depsWithoutProviders());
    const output = jest.fn();

    await action.handler({
      ...createMockActionContext(),
      input: {
        app: exampleAppRef,
        environment: 'dev',
        name: 'DATABASE_PASSWORD',
      },
      secrets: { value: 'example-value' },
      output,
      getInitiatorCredentials: async () => mockCredentials.user(exampleUserRef),
    } as unknown as Parameters<typeof action.handler>[0]);

    expect(output).toHaveBeenCalledWith('created', true);
  });
});

describe('the start of the module', () => {
  async function warningsAtStart(login?: object): Promise<string[]> {
    const logger = mockServices.logger.mock();
    logger.child.mockReturnValue(logger);
    await startTestBackend({
      extensionPoints: [
        [scaffolderActionsExtensionPoint, { addActions: jest.fn() }],
      ],
      features: [
        scaffolderModuleAwsAppSecrets,
        logger.factory,
        mockServices.rootConfig.factory({
          data: {
            appSecrets: { ...configWithoutLogin, ...(login ? { login } : {}) },
          },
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
      ],
    });
    return logger.warn.mock.calls.map(([message]) => message);
  }

  it('logs that the login client action refuses to run without identityProviders', async () => {
    expect(await warningsAtStart(loginWithoutProviders)).toEqual([
      'appSecrets.login.identityProviders is not configured: the action aws:cognito:app-login-client:ensure refuses to run',
    ]);
  });

  it.each([
    [
      'with identityProviders',
      { ...loginWithoutProviders, identityProviders: ['ExampleIdp'] },
    ],
    ['without the login block', undefined],
  ])('logs no warning %s', async (_name, login) => {
    expect(await warningsAtStart(login)).toEqual([]);
  });
});
