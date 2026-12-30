import { mockCredentials, mockServices } from '@backstage/backend-test-utils';
import { Entity } from '@backstage/catalog-model';
import { catalogServiceMock } from '@backstage/plugin-catalog-node/testUtils';
import { AuthorizeResult } from '@backstage/plugin-permission-common';
import { githubWorkflowReadPermission } from '@veecode-platform/github-workflows-common/permissions';
import { createAuthorizer } from './authorize';

const SOURCE_LOCATION = 'backstage.io/source-location';
const MANAGED_BY_LOCATION = 'backstage.io/managed-by-location';

function component(
  name: string,
  annotations: Record<string, string>,
  slug = 'example-org/shop',
): Entity {
  return {
    apiVersion: 'backstage.io/v1alpha1',
    kind: 'Component',
    metadata: {
      name,
      annotations: { 'github.com/project-slug': slug, ...annotations },
    },
  };
}

function setup(options: { entities: Entity[]; decision?: AuthorizeResult }) {
  const catalog = catalogServiceMock({ entities: options.entities });
  const authorize = createAuthorizer({
    httpAuth: mockServices.httpAuth(),
    permissions: mockServices.permissions.mock({
      authorize: async requests =>
        requests.map(() => ({
          result: (options.decision ?? AuthorizeResult.ALLOW) as any,
        })),
    }),
    catalog,
  });
  const request = {
    headers: { authorization: mockCredentials.user.header('user:default/ana') },
  } as any;
  return {
    catalog,
    authorizeRead: (hostname: string, githubRepoSlug: string) =>
      authorize(request, githubWorkflowReadPermission, {
        hostname,
        githubRepoSlug,
      }),
  };
}

describe('createAuthorizer', () => {
  it.each([
    ['no location', {}, 'github.com'],
    [
      'a github.com source location',
      { [SOURCE_LOCATION]: 'url:https://github.com/example-org/shop/' },
      'github.com',
    ],
    [
      'a GitHub Enterprise source location',
      { [SOURCE_LOCATION]: 'url:https://ghe.example.com/example-org/shop/' },
      'ghe.example.com',
    ],
    [
      'only a managed-by location',
      {
        [MANAGED_BY_LOCATION]:
          'url:https://ghe.example.com/example-org/shop/blob/main/catalog-info.yaml',
      },
      'ghe.example.com',
    ],
    [
      'a source location that differs from the managed-by location',
      {
        [SOURCE_LOCATION]: 'url:https://ghe.example.com/example-org/shop/',
        [MANAGED_BY_LOCATION]:
          'url:https://github.com/example-org/catalog/blob/main/all.yaml',
      },
      'ghe.example.com',
    ],
    [
      'a file location',
      { [MANAGED_BY_LOCATION]: 'file:/app/examples/entities.yaml' },
      'github.com',
    ],
    [
      'an ssh source location',
      { [SOURCE_LOCATION]: 'url:git@ghe.example.com:example-org/shop.git' },
      'ghe.example.com',
    ],
  ])(
    'accepts the repository of an entity with %s',
    async (_, annotations, hostname) => {
      const { authorizeRead } = setup({
        entities: [component('shop', annotations)],
      });

      await expect(
        authorizeRead(hostname, 'example-org/shop'),
      ).resolves.toEqual({
        hostname,
        githubRepoSlug: 'example-org/shop',
      });
    },
  );

  it('refuses a repository that no entity points to', async () => {
    const { authorizeRead } = setup({ entities: [component('shop', {})] });

    await expect(
      authorizeRead('github.com', 'example-org/other'),
    ).rejects.toMatchObject({ name: 'NotAllowedError' });
  });

  it('refuses a repository with the same name on another host', async () => {
    const { authorizeRead } = setup({ entities: [component('shop', {})] });

    await expect(
      authorizeRead('ghe.example.com', 'example-org/shop'),
    ).rejects.toMatchObject({ name: 'NotAllowedError' });
  });

  it.each(['', 'example-org/other,kind=component'])(
    'refuses the repository name %p when the catalog answers another repository',
    async slug => {
      const { authorizeRead, catalog } = setup({ entities: [] });
      jest
        .spyOn(catalog, 'streamEntities')
        .mockImplementation(async function* pages() {
          yield [component('shop', {})];
        });

      await expect(authorizeRead('github.com', slug)).rejects.toMatchObject({
        name: 'NotAllowedError',
      });
    },
  );

  it('accepts the host and the name in another letter case', async () => {
    const { authorizeRead } = setup({
      entities: [component('shop', {}, 'Example-Org/Shop')],
    });

    await expect(
      authorizeRead('GitHub.com', 'example-org/shop'),
    ).resolves.toEqual({
      hostname: 'github.com',
      githubRepoSlug: 'Example-Org/Shop',
    });
  });

  it('finds an entity beyond the first page of the catalog', async () => {
    const onGithub = Array.from({ length: 600 }, (_, i) =>
      component(`shop-${i}`, {}),
    );
    const { authorizeRead } = setup({
      entities: [
        ...onGithub,
        component('shop-enterprise', {
          [SOURCE_LOCATION]: 'url:https://ghe.example.com/example-org/shop/',
        }),
      ],
    });

    await expect(
      authorizeRead('ghe.example.com', 'example-org/shop'),
    ).resolves.toEqual({
      hostname: 'ghe.example.com',
      githubRepoSlug: 'example-org/shop',
    });
  });

  it('skips an entity whose location cannot be read', async () => {
    const { authorizeRead } = setup({
      entities: [
        component('broken', { [SOURCE_LOCATION]: 'url:https://' }),
        component('shop', {}),
      ],
    });

    await expect(
      authorizeRead('github.com', 'example-org/shop'),
    ).resolves.toBeDefined();
  });

  it('asks the catalog only for the entities of the repository, as the caller', async () => {
    const { authorizeRead, catalog } = setup({
      entities: [component('shop', {})],
    });
    const query = jest.spyOn(catalog, 'streamEntities');

    await authorizeRead('github.com', 'example-org/shop');

    expect(query).toHaveBeenCalledTimes(1);
    expect(query).toHaveBeenCalledWith(
      expect.objectContaining({
        filter: {
          'metadata.annotations.github.com/project-slug': 'example-org/shop',
        },
      }),
      { credentials: mockCredentials.user('user:default/ana') },
    );
  });

  it('refuses a caller without the permission and names it', async () => {
    const { authorizeRead } = setup({
      entities: [component('shop', {})],
      decision: AuthorizeResult.DENY,
    });

    await expect(
      authorizeRead('github.com', 'example-org/shop'),
    ).rejects.toThrow(/github\.workflow\.read/);
  });
});
