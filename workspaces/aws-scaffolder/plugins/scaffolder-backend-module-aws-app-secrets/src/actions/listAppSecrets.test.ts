import { DescribeSecretCommand } from '@aws-sdk/client-secrets-manager';
import { AssumeRoleCommand } from '@aws-sdk/client-sts';
import type {
  BackstageCredentials,
  LoggerService,
} from '@backstage/backend-plugin-api';
import { mockCredentials } from '@backstage/backend-test-utils';
import {
  exampleAppRef,
  exampleComponent,
  exampleSettings,
  exampleSystem,
  exampleUserRef,
  fakeWorld,
} from '../fixtures';
import type { ActionsRegistryService } from '@backstage/backend-plugin-api/alpha';
import {
  type ListAppSecretsDependencies,
  registerListAppSecretsAction,
} from './listAppSecrets';
import { appSecretsListAllPermission } from '../permissions';

const exampleCredentials = () => mockCredentials.user(exampleUserRef);

const mockStsSend = jest.fn();
const mockSecretsSend = jest.fn();

jest.mock('@aws-sdk/client-sts', () => ({
  ...jest.requireActual('@aws-sdk/client-sts'),
  STSClient: jest.fn(() => ({ send: mockStsSend })),
}));

jest.mock('@aws-sdk/client-secrets-manager', () => ({
  ...jest.requireActual('@aws-sdk/client-secrets-manager'),
  SecretsManagerClient: jest.fn(() => ({ send: mockSecretsSend })),
}));

const devDeclarationUrl =
  'https://git.example.com/example-org/example-app/blob/main/apps/example-component/config/dev.yaml';
const stagingDeclarationUrl =
  'https://git.example.com/example-org/example-app/blob/main/apps/example-component/config/staging.yaml';
const exampleCredentialsResponse = {
  Credentials: {
    AccessKeyId: 'example-access-key-id',
    SecretAccessKey: 'example-secret-access-key',
    SessionToken: 'example-session-token',
    Expiration: new Date('2030-01-01T00:00:00Z'),
  },
};

function awsError(name: string): Error {
  return Object.assign(new Error(`example ${name}`), { name });
}

/** Secret metadata by path. A path missing from the map does not exist. */
function secretsByPath(metadata: Record<string, object>) {
  mockSecretsSend.mockImplementation(async command => {
    const path = (command as DescribeSecretCommand).input.SecretId as string;
    if (!(path in metadata)) {
      throw awsError('ResourceNotFoundException');
    }
    return metadata[path];
  });
}

const devPath = (name: string) =>
  `/example-cluster/apps/example-app/dev/${name}`;
const stagingPath = (name: string) =>
  `/example-cluster/apps/example-app/staging/${name}`;

const logger = { warn: jest.fn() };

beforeEach(() => {
  jest.clearAllMocks();
  mockStsSend.mockReset();
  mockSecretsSend.mockReset();
  mockStsSend.mockResolvedValue(exampleCredentialsResponse);
});

function registeredOptions(deps: ListAppSecretsDependencies) {
  const register = jest.fn();
  registerListAppSecretsAction(
    { register } as unknown as ActionsRegistryService,
    deps,
  );
  return register.mock.calls[0][0];
}

async function list(
  deps: ListAppSecretsDependencies,
  options: { app?: string; credentials?: BackstageCredentials } = {},
) {
  return registeredOptions(deps).action({
    input: { app: options.app ?? exampleAppRef },
    credentials: options.credentials ?? exampleCredentials(),
    logger: logger as unknown as LoggerService,
  });
}

async function failureOf(pending: Promise<unknown>): Promise<Error> {
  const outcome = await pending.then(
    () => undefined,
    (error: unknown) => error,
  );
  if (!(outcome instanceof Error)) {
    throw new Error('expected the action to fail');
  }
  return outcome;
}

function fakeWorldWithTwoEnvironments(
  options: Partial<Parameters<typeof fakeWorld>[0]> = {},
) {
  return fakeWorld({
    components: [exampleComponent('example-component')],
    files: {
      [devDeclarationUrl]: 'secrets:\n  - DATABASE_PASSWORD\n  - API_TOKEN\n',
      [stagingDeclarationUrl]: 'secrets:\n  - DATABASE_PASSWORD\n',
    },
    ...options,
  });
}

describe('list-app-secrets', () => {
  it('reports, for each configured environment, each declared name with whether it has a value and when it last changed', async () => {
    secretsByPath({
      [devPath('DATABASE_PASSWORD')]: {
        LastChangedDate: new Date('2026-10-01T08:00:00.000Z'),
      },
    });
    const world = fakeWorldWithTwoEnvironments();

    const result = await list(world.deps);

    expect(result).toEqual({
      output: {
        environments: {
          dev: {
            API_TOKEN: { hasValue: false },
            DATABASE_PASSWORD: {
              hasValue: true,
              lastChangedDate: '2026-10-01T08:00:00.000Z',
            },
          },
          staging: {
            DATABASE_PASSWORD: { hasValue: false },
          },
        },
      },
    });
  });

  it('asks Secrets Manager only for metadata of each declared path', async () => {
    secretsByPath({});
    const world = fakeWorldWithTwoEnvironments();

    await list(world.deps);

    const commands = mockSecretsSend.mock.calls.map(([command]) => command);
    expect(commands.length).toBeGreaterThan(0);
    expect(
      commands.every(command => command instanceof DescribeSecretCommand),
    ).toBe(true);
    expect(commands.map(command => command.input.SecretId)).toEqual(
      expect.arrayContaining([
        devPath('API_TOKEN'),
        stagingPath('DATABASE_PASSWORD'),
      ]),
    );
  });

  it('counts a secret scheduled for deletion as having no value', async () => {
    secretsByPath({
      [devPath('DATABASE_PASSWORD')]: {
        DeletedDate: new Date('2026-10-20T00:00:00.000Z'),
        LastChangedDate: new Date('2026-10-01T08:00:00.000Z'),
      },
    });
    const world = fakeWorldWithTwoEnvironments();

    const result = await list(world.deps);

    expect(result.output.environments.dev.DATABASE_PASSWORD).toEqual({
      hasValue: false,
    });
  });

  it('does not describe a declared name the register action would refuse, and says so in the log', async () => {
    secretsByPath({});
    const world = fakeWorld({
      components: [exampleComponent('example-component')],
      files: {
        [devDeclarationUrl]: 'secrets:\n  - PORT\n  - database-password\n',
        [stagingDeclarationUrl]: 'secrets: []\n',
      },
    });

    const result = await list(world.deps);

    expect(result.output.environments.dev).toEqual({});
    expect(mockSecretsSend).not.toHaveBeenCalled();
    expect(logger.warn).toHaveBeenCalledWith(
      'skipped the declared name "PORT" of system:default/example-app: name "PORT" is reserved for the platform',
    );
    expect(logger.warn).toHaveBeenCalledWith(
      expect.stringContaining('skipped the declared name "database-password"'),
    );
  });

  it('reads through the writer role with the list session name and the user as source identity', async () => {
    secretsByPath({});
    const world = fakeWorldWithTwoEnvironments();

    await list(world.deps);

    const assume = mockStsSend.mock.calls[0][0];
    expect(assume).toBeInstanceOf(AssumeRoleCommand);
    expect(assume.input).toEqual({
      RoleArn: 'arn:aws:iam::123456789012:role/example-secret-writer',
      RoleSessionName: 'list-app-secrets',
      SourceIdentity: 'example.user',
      Policy: expect.any(String),
    });
  });

  it('narrows the session to DescribeSecret on the paths of each configured environment', async () => {
    secretsByPath({});
    const world = fakeWorldWithTwoEnvironments();

    await list(world.deps);

    const policy = JSON.parse(mockStsSend.mock.calls[0][0].input.Policy);
    expect(policy).toEqual({
      Version: '2012-10-17',
      Statement: [
        {
          Effect: 'Allow',
          Action: ['secretsmanager:DescribeSecret'],
          Resource: [
            'arn:aws:secretsmanager:us-east-1:*:secret:/example-cluster/apps/example-app/dev/*-??????',
            'arn:aws:secretsmanager:us-east-1:*:secret:/example-cluster/apps/example-app/staging/*-??????',
          ],
        },
      ],
    });
  });

  it('keeps the session policy under 2,048 characters with more environments', async () => {
    secretsByPath({});
    const world = fakeWorld();

    await list({
      ...world.deps,
      settings: {
        ...exampleSettings,
        environments: ['dev', 'staging', 'production', 'qa', 'sandbox'],
      },
    });

    const policy: string = mockStsSend.mock.calls[0][0].input.Policy;
    expect(policy.length).toBeLessThan(2048);
  });

  it('refuses an app the user does not own, before any AWS call', async () => {
    const world = fakeWorld({
      ownershipRefs: ['group:default/other-team'],
      components: [exampleComponent('example-component')],
      files: { [devDeclarationUrl]: 'secrets: [API_TOKEN]\n' },
    });

    const error = await failureOf(list(world.deps));

    expect(error.message).toBe(
      `the user does not own System "system:default/example-app"`,
    );
    expect(world.catalog.getEntityByRef).toHaveBeenCalledWith(exampleAppRef, {
      credentials: expect.anything(),
    });
    expect(mockStsSend).not.toHaveBeenCalled();
    expect(mockSecretsSend).not.toHaveBeenCalled();
  });

  it('reads the paths of the System namespace when the path pattern names it', async () => {
    secretsByPath({
      '/example-cluster/other-ns/apps/example-app/dev/DATABASE_PASSWORD': {
        LastChangedDate: new Date('2026-10-01T08:00:00.000Z'),
      },
    });
    const world = fakeWorld({
      appRef: 'system:other-ns/example-app',
      system: exampleSystem({
        metadata: { name: 'example-app', namespace: 'other-ns' },
      }),
      components: [exampleComponent('example-component')],
      files: { [devDeclarationUrl]: 'secrets:\n  - DATABASE_PASSWORD\n' },
    });

    const result = await list(
      {
        ...world.deps,
        settings: {
          ...exampleSettings,
          pathPattern: '/{cluster}/{namespace}/apps/{app}/{environment}/{name}',
        },
      },
      { app: 'system:other-ns/example-app' },
    );

    expect(result.output.environments.dev).toEqual({
      DATABASE_PASSWORD: {
        hasValue: true,
        lastChangedDate: '2026-10-01T08:00:00.000Z',
      },
    });
  });

  it('refuses a System outside the default namespace when the path pattern has no {namespace}, before any AWS call', async () => {
    const world = fakeWorld({
      appRef: 'system:other-ns/example-app',
      system: exampleSystem({
        metadata: { name: 'example-app', namespace: 'other-ns' },
      }),
      components: [exampleComponent('example-component')],
      files: { [devDeclarationUrl]: 'secrets: [API_TOKEN]\n' },
    });

    const error = await failureOf(
      list(world.deps, { app: 'system:other-ns/example-app' }),
    );

    expect(error.message).toMatch(
      /^System "system:other-ns\/example-app" is outside the "default" namespace/,
    );
    expect(mockStsSend).not.toHaveBeenCalled();
    expect(mockSecretsSend).not.toHaveBeenCalled();
  });

  it('refuses a caller that is not a user', async () => {
    const world = fakeWorldWithTwoEnvironments();

    const error = await failureOf(
      list(world.deps, { credentials: mockCredentials.service() }),
    );

    expect(error.message).toBe(
      'only a signed-in user can work with app secrets',
    );
    expect(mockStsSend).not.toHaveBeenCalled();
  });

  it('is registered as a read-only, idempotent action', () => {
    const options = registeredOptions(fakeWorld().deps);

    expect(options.name).toBe('list-app-secrets');
    expect(options.attributes).toEqual({ readOnly: true, idempotent: true });
  });
});

describe('list-app-secrets: the list permission', () => {
  const otherTeam = ['group:default/other-team'];
  const notOwned = 'the user does not own System "system:default/example-app"';

  it('lets a caller who holds aws-app-secrets.list.all read the secrets of a System another team owns, with the reads of the owner', async () => {
    secretsByPath({
      [devPath('DATABASE_PASSWORD')]: {
        LastChangedDate: new Date('2026-10-01T08:00:00.000Z'),
      },
    });
    const world = fakeWorldWithTwoEnvironments({
      ownershipRefs: otherTeam,
      readAllEnabled: true,
      holdsListAll: true,
    });

    const result = await list(world.deps);

    expect(result).toEqual({
      output: {
        environments: {
          dev: {
            API_TOKEN: { hasValue: false },
            DATABASE_PASSWORD: {
              hasValue: true,
              lastChangedDate: '2026-10-01T08:00:00.000Z',
            },
          },
          staging: {
            DATABASE_PASSWORD: { hasValue: false },
          },
        },
      },
    });
    expect(world.permissions.authorize).toHaveBeenCalledWith(
      [{ permission: appSecretsListAllPermission }],
      expect.anything(),
    );
    expect(mockStsSend).toHaveBeenCalledTimes(1);
  });

  it('accepts the owner without asking the grant, even when the grant check would fail', async () => {
    secretsByPath({});
    const world = fakeWorldWithTwoEnvironments({
      readAllEnabled: true,
      holdsListAll: false,
      permissionFails: true,
    });

    await expect(list(world.deps)).resolves.toMatchObject({
      output: { environments: { dev: expect.any(Object) } },
    });
    expect(world.permissions.authorize).not.toHaveBeenCalled();
    expect(logger.warn).not.toHaveBeenCalled();
  });

  it('does not ask for the grant when the key is off, and refuses a non-owner', async () => {
    const world = fakeWorldWithTwoEnvironments({
      ownershipRefs: otherTeam,
      readAllEnabled: false,
      holdsListAll: true,
    });

    const error = await failureOf(list(world.deps));

    expect(error.message).toBe(notOwned);
    expect(world.permissions.authorize).not.toHaveBeenCalled();
    expect(mockStsSend).not.toHaveBeenCalled();
    expect(mockSecretsSend).not.toHaveBeenCalled();
  });

  it('refuses a non-owner who does not hold the grant, before any AWS call', async () => {
    const world = fakeWorldWithTwoEnvironments({
      ownershipRefs: otherTeam,
      readAllEnabled: true,
      holdsListAll: false,
    });

    const error = await failureOf(list(world.deps));

    expect(error.message).toBe(notOwned);
    expect(world.permissions.authorize).toHaveBeenCalled();
    expect(mockStsSend).not.toHaveBeenCalled();
    expect(mockSecretsSend).not.toHaveBeenCalled();
  });

  it('refuses a non-owner with the same message when the grant check fails, and logs no one', async () => {
    const world = fakeWorldWithTwoEnvironments({
      ownershipRefs: otherTeam,
      readAllEnabled: true,
      holdsListAll: false,
      permissionFails: true,
    });

    const error = await failureOf(list(world.deps));

    expect(error.message).toBe(notOwned);
    expect(mockStsSend).not.toHaveBeenCalled();
    expect(logger.warn).toHaveBeenCalledTimes(1);
    const logged = logger.warn.mock.calls[0][0] as string;
    expect(logged).toContain('aws-app-secrets.list.all');
    expect(logged).not.toContain('example.user');
    expect(logged).not.toContain('other-team');
    expect(logged).not.toContain('example-app');
  });

  it('refuses a holder who is not a user, before the grant is asked', async () => {
    const world = fakeWorldWithTwoEnvironments({
      readAllEnabled: true,
      holdsListAll: true,
    });

    const error = await failureOf(
      list(world.deps, { credentials: mockCredentials.service() }),
    );

    expect(error.message).toBe(
      'only a signed-in user can work with app secrets',
    );
    expect(world.permissions.authorize).not.toHaveBeenCalled();
    expect(mockStsSend).not.toHaveBeenCalled();
  });

  it('still needs the System: a holder gets the not-found refusal for an app outside the catalog', async () => {
    const world = fakeWorldWithTwoEnvironments({
      system: undefined,
      readAllEnabled: true,
      holdsListAll: true,
    });

    const error = await failureOf(list(world.deps));

    expect(error.message).toBe(
      'System "system:default/example-app" was not found, or the user cannot read it',
    );
    expect(world.permissions.authorize).not.toHaveBeenCalled();
    expect(mockStsSend).not.toHaveBeenCalled();
  });
});
