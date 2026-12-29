import type { Entity } from '@backstage/catalog-model';
import type {
  AuthService,
  BackstageCredentials,
  PermissionsService,
  UrlReaderService,
  UserInfoService,
} from '@backstage/backend-plugin-api';
import type { CatalogService } from '@backstage/plugin-catalog-node';
import { AuthorizeResult } from '@backstage/plugin-permission-common';
import type { AppSecretsSettings, LoginSettings } from './config';
import type { AppSecretsDependencies } from './dependencies';
import type { ListPermissionServices } from './ownership';

export const exampleLoginSettings: LoginSettings = {
  userPoolId: 'us-east-1_ExamplePool',
  region: 'us-east-1',
  appUrlPattern: 'https://{app}.example.test',
  clientNamePattern: '{app}.{environment}',
  identityProviders: ['Google'],
};

export const exampleSettings: AppSecretsSettings = {
  region: 'us-east-1',
  writerRoleArn: 'arn:aws:iam::123456789012:role/example-secret-writer',
  pathPattern: '/{cluster}/apps/{app}/{environment}/{name}',
  cluster: 'example-cluster',
  environments: ['dev', 'staging'],
  declarationFile: 'config/{environment}.yaml',
  reservedNames: ['PORT', 'OTEL_SERVICE_NAME'],
  reservedPrefixes: ['OTEL_'],
  listAll: false,
  login: exampleLoginSettings,
};

export const exampleUserRef = 'user:default/example.user';
export const exampleTeamRef = 'group:default/example-team';
export const exampleAppRef = 'system:default/example-app';
export const exampleLocation =
  'https://git.example.com/example-org/example-app/blob/main/apps/example-component/catalog-info.yaml';

export function exampleSystem(overrides: Partial<Entity> = {}): Entity {
  return {
    apiVersion: 'backstage.io/v1alpha1',
    kind: 'System',
    metadata: { name: 'example-app', namespace: 'default' },
    spec: { owner: exampleTeamRef },
    ...overrides,
  } as Entity;
}

export function exampleComponent(
  name: string,
  locationUrl: string = exampleLocation,
): Entity {
  return {
    apiVersion: 'backstage.io/v1alpha1',
    kind: 'Component',
    metadata: {
      name,
      namespace: 'default',
      annotations: { 'backstage.io/managed-by-location': `url:${locationUrl}` },
    },
    spec: { type: 'service', lifecycle: 'production', owner: exampleTeamRef },
  } as Entity;
}

export function notFound(url: string): Error {
  return Object.assign(new Error(`no file at ${url}`), {
    name: 'NotFoundError',
  });
}

export interface FakeWorld {
  deps: AppSecretsDependencies & ListPermissionServices;
  catalog: { getEntityByRef: jest.Mock; getEntities: jest.Mock };
  userInfo: { getUserInfo: jest.Mock };
  urlReader: { readUrl: jest.Mock };
  permissions: { authorize: jest.Mock };
}

export function fakeWorld(
  options: {
    system?: Entity | undefined;
    appRef?: string;
    ownershipRefs?: string[];
    components?: Entity[];
    files?: Record<string, string>;
    now?: Date;
    randomBytes?: (size: number) => Buffer;
    systemHiddenFromUsers?: boolean;
    userRef?: string;
    /** appSecrets.listAll and permission.enabled both on. Off by default, as in an app without them. */
    readAllEnabled?: boolean;
    /** Whether the permission framework answers ALLOW for aws-app-secrets.list.all. */
    holdsListAll?: boolean;
    /** Whether the permission framework fails when it is asked. */
    permissionFails?: boolean;
  } = {},
): FakeWorld {
  const system = 'system' in options ? options.system : exampleSystem();
  const appRef = options.appRef ?? exampleAppRef;
  const principalType = (credentials?: BackstageCredentials) =>
    (credentials?.principal as { type: string } | undefined)?.type;
  const catalog = {
    getEntityByRef: jest.fn(
      async (
        ref: string,
        requestOptions?: { credentials?: BackstageCredentials },
      ) =>
        ref === appRef &&
        !(
          options.systemHiddenFromUsers &&
          principalType(requestOptions?.credentials) === 'user'
        )
          ? system
          : undefined,
    ),
    getEntities: jest.fn(async () => ({
      items: options.components ?? [],
    })),
  };
  const userInfo = {
    getUserInfo: jest.fn(async () => ({
      userEntityRef: options.userRef ?? exampleUserRef,
      ownershipEntityRefs: options.ownershipRefs ?? [exampleTeamRef],
    })),
  };
  const files = options.files ?? {};
  const urlReader = {
    readUrl: jest.fn(async (url: string) => {
      if (!(url in files)) {
        throw notFound(url);
      }
      return { buffer: async () => Buffer.from(files[url], 'utf8') };
    }),
  };
  const auth = {
    isPrincipal: (credentials: BackstageCredentials, type: string) =>
      (credentials.principal as { type: string }).type === type,
    getOwnServiceCredentials: async () =>
      ({
        principal: { type: 'service', subject: 'plugin:scaffolder' },
      } as unknown as BackstageCredentials),
  };
  const permissions = {
    authorize: jest.fn(async (requests: unknown[]) => {
      if (options.permissionFails) {
        throw new Error(
          'example permission failure for user:default/example.user',
        );
      }
      return requests.map(() => ({
        result: options.holdsListAll
          ? AuthorizeResult.ALLOW
          : AuthorizeResult.DENY,
      }));
    }),
  };
  return {
    catalog,
    userInfo,
    urlReader,
    permissions,
    deps: {
      settings: exampleSettings,
      auth: auth as unknown as AuthService,
      catalog: catalog as unknown as CatalogService,
      userInfo: userInfo as unknown as UserInfoService,
      urlReader: urlReader as unknown as UrlReaderService,
      now: () => options.now ?? new Date('2026-11-04T12:00:00.000Z'),
      randomBytes: options.randomBytes ?? (size => Buffer.alloc(size, 1)),
      permissions: permissions as unknown as PermissionsService,
      readAllEnabled: options.readAllEnabled ?? false,
    },
  };
}
