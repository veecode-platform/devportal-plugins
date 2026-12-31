import { mockCredentials, mockServices } from '@backstage/backend-test-utils';
import type { Entity } from '@backstage/catalog-model';
import { catalogServiceMock } from '@backstage/plugin-catalog-node/testUtils';
import { AuthorizeResult } from '@backstage/plugin-permission-common';
import { type AccessDependencies, requireReadableApp } from './access';
import { LOCATION as APPS, settingsWith, systemOf } from './fixtures';

const LOCATION = 'backstage.io/managed-by-location';
const ROOT = 'url:https://gitlab.example.com/example-org/apps';

function owned(name: string, owner = 'user:default/jane'): Entity {
  return {
    ...systemOf(name),
    spec: { owner },
    relations: [{ type: 'ownedBy', targetRef: owner }],
  };
}

function component(
  name: string,
  app: string,
  location = `${ROOT}/${app}/-/blob/main/catalog-info.yaml`,
): Entity {
  return {
    apiVersion: 'backstage.io/v1alpha1',
    kind: 'Component',
    metadata: {
      name,
      namespace: 'default',
      annotations: { [LOCATION]: location },
    },
    spec: {},
    relations: [{ type: 'partOf', targetRef: `system:default/${app}` }],
  };
}

function depsWith(options: {
  entities: Entity[];
  user?: string;
  groups?: string[];
  readAll?: boolean;
  permissionsEnabled?: boolean;
  /** The key of the configuration that turns the permission on. */
  readAllConfigured?: boolean;
  location?: string;
  entityKind?: string;
}): AccessDependencies {
  const user = options.user ?? 'user:default/jane';
  return {
    auth: mockServices.auth(),
    catalog: catalogServiceMock({ entities: options.entities }),
    userInfo: mockServices.userInfo({
      userEntityRef: user,
      ownershipEntityRefs: [user, ...(options.groups ?? [])],
    } as never),
    permissions: mockServices.permissions.mock({
      authorize: async requests =>
        requests.map(() => ({
          result: options.readAll
            ? AuthorizeResult.ALLOW
            : AuthorizeResult.DENY,
        })) as never,
    }),
    permissionsEnabled: options.permissionsEnabled ?? true,
    settings: settingsWith({
      ...(options.readAllConfigured === false ? {} : { readAll: true }),
      app: {
        location: options.location ?? APPS,
        labels: { namespace: '{app}' },
        ...(options.entityKind ? { entityKind: options.entityKind } : {}),
      },
    }),
  };
}

const read = (deps: AccessDependencies, app = 'shop') =>
  requireReadableApp(deps, app, mockCredentials.user('user:default/jane'));

describe('requireReadableApp', () => {
  it.each(['shop', 'system:default/shop', ' System:default/Shop '])(
    'lets the owner in, by the name %p',
    async name => {
      const app = await read(
        depsWith({ entities: [owned('shop'), component('shop-back', 'shop')] }),
        name,
      );

      expect(app).toMatchObject({
        name: 'shop',
        access: 'owner',
        pieces: [{ name: 'back' }],
      });
    },
  );

  it('lets in a member of the group that owns the app', async () => {
    const deps = depsWith({
      entities: [owned('shop', 'group:default/sales')],
      groups: ['group:default/sales'],
    });

    await expect(read(deps)).resolves.toMatchObject({ access: 'owner' });
  });

  it('refuses the app of someone else and names the apps of the person', async () => {
    const deps = depsWith({
      entities: [owned('shop', 'user:default/john'), owned('contracts')],
    });

    await expect(read(deps)).rejects.toThrow(
      /does not own "shop".*The apps of this person are: contracts\./,
    );
  });

  it('names the apps of the person when the name is wrong', async () => {
    const deps = depsWith({ entities: [owned('contracts')] });

    await expect(read(deps, 'contract')).rejects.toThrow(
      /no app with the name "contract".*are: contracts\./,
    );
  });

  it('lets in who may read every app, and says that it was not as owner', async () => {
    const deps = depsWith({
      entities: [owned('shop', 'user:default/john')],
      readAll: true,
    });

    await expect(read(deps)).resolves.toMatchObject({ access: 'read_all' });
  });

  it.each([
    ['the portal checks none', { permissionsEnabled: false }],
    ['the configuration does not turn it on', { readAllConfigured: false }],
  ])(
    'ignores the permission when %s, because then everyone may have it',
    async (_case, options) => {
      const deps = depsWith({
        entities: [owned('shop', 'user:default/john')],
        readAll: true,
        ...options,
      });

      await expect(read(deps)).rejects.toThrow(/does not own/);
    },
  );

  it('refuses a service', async () => {
    await expect(
      requireReadableApp(
        depsWith({ entities: [owned('shop')] }),
        'shop',
        mockCredentials.service(),
      ),
    ).rejects.toThrow(/signed-in user/);
  });

  it('refuses an app of the same name in another catalog namespace', async () => {
    const other = owned('shop');
    other.metadata.namespace = 'other';

    await expect(
      read(depsWith({ entities: [other] }), 'system:other/shop'),
    ).rejects.toThrow(/no app with the name/);
  });

  it.each([
    ['another repository', `${ROOT}/contracts/-/blob/main/catalog-info.yaml`],
    [
      'a repository whose name starts the same',
      `${ROOT}/shop-2/-/blob/main/a.yaml`,
    ],
    [
      'a path that walks out',
      `${ROOT}/shop/-/../../contracts/-/blob/main/a.yaml`,
    ],
    [
      'an encoded path that walks out',
      `${ROOT}/shop/-/%2e%2e/%2e%2e/contracts/-/blob/a.yaml`,
    ],
    ['encoded slashes', `${ROOT}/shop/-/..%2f..%2fcontracts/-/blob/a.yaml`],
    [
      'another host',
      'url:https://gitlab.example.org/example-org/apps/shop/-/blob/a.yaml',
    ],
    [
      'a user in the address',
      'url:https://a@gitlab.example.com/example-org/apps/shop/-/blob/a.yaml',
    ],
    ['a file', 'file:/example-org/apps/shop/-/a.yaml'],
    ...['\t', '\r', '\n'].map(cut => [
      `an encoded path that ${JSON.stringify(cut)} cuts in two`,
      `${ROOT}/shop/-/blob/main/%2${cut}e%2${cut}e%2${cut}fdraft/a.yaml`,
    ]),
  ])('refuses an app that comes from %s', async (_case, location) => {
    const system = owned('shop');
    system.metadata.annotations = { [LOCATION]: location };

    await expect(
      read(depsWith({ entities: [system], readAll: true })),
    ).rejects.toThrow(/does not say that "shop" comes from its own repository/);
  });

  it('accepts the branch of the configuration and no other when the address keeps it in the query', async () => {
    const root = 'https://bitbucket.example.com/projects/EX/repos/shop/browse';
    const from = (address: string) => {
      const system = owned('shop');
      system.metadata.annotations = { [LOCATION]: `url:${address}` };
      return read(
        depsWith({
          entities: [system],
          location:
            'https://bitbucket.example.com/projects/EX/repos/{app}/browse?at=main',
        }),
      );
    };
    const file = `${root}/catalog-info.yaml`;

    await expect(from(`${file}?at=main`)).resolves.toMatchObject({
      name: 'shop',
    });
    for (const address of [
      file,
      `${file}?at=draft`,
      `${file}?at=main&at=draft`,
      `${file}?at=main#x`,
    ]) {
      await expect(from(address)).rejects.toThrow(/comes from its own/);
    }
  });

  it.each([
    ['one that names another key', 'ref=a%3Db', 'ref%3Da=b', /its own/],
    [
      'the same values in another order',
      'ref=a&ref=b',
      'ref=b&ref=a',
      /its own/,
    ],
    [
      'the same keys in another order',
      'path=x&ref=a',
      'ref=a&path=x',
      /^shop$/,
    ],
  ])('compares a query with %s', async (_case, wanted, given, outcome) => {
    const system = owned('shop');
    system.metadata.annotations = {
      [LOCATION]: `${ROOT}/shop/catalog-info.yaml?${given}`,
    };
    const location = `${ROOT.slice('url:'.length)}/{app}/?${wanted}`;

    const answer = await read(depsWith({ entities: [system], location })).then(
      ({ name }) => name,
      ({ message }) => message,
    );

    expect(answer).toMatch(outcome);
  });

  it('refuses a query that the configuration does not name', async () => {
    const system = owned('shop');
    system.metadata.annotations = {
      [LOCATION]: `${ROOT}/shop/-/blob/main/catalog-info.yaml?ref=draft`,
    };

    await expect(read(depsWith({ entities: [system] }))).rejects.toThrow(
      /comes from its own/,
    );
  });

  it('puts the name in every place of the address', async () => {
    const system = owned('shop');
    system.metadata.annotations = {
      [LOCATION]:
        'url:https://git.example.com/shop/shop-code/blob/main/catalog-info.yaml',
    };
    const location = 'https://git.example.com/{app}/{app}-code/blob/main/';

    await expect(
      read(depsWith({ entities: [system], location })),
    ).resolves.toMatchObject({ name: 'shop' });
  });

  it.each(['shop_api', 'shop.api', 'Shop'])(
    'says that the portal cannot read the logs of a name such as %p, and blames no repository',
    async name => {
      const refused = read(
        depsWith({ entities: [owned(name), component('back', name)] }),
        name,
      );

      await expect(refused).rejects.toThrow(
        `The portal finds logs by the app's name, and it can do that only for a name of up to 63 lowercase letters, digits and hyphens. "${name}" is not one, so the portal cannot read its logs. Tell whoever runs this portal; do not change the code.`,
      );
      await expect(refused).rejects.not.toThrow(/repository/);
    },
  );

  it.each([
    [
      [owned('shop_api')],
      /no app of this person.*owns shop_api, whose logs the portal cannot read/,
    ],
    [
      [owned('contracts'), owned('shop_api')],
      /are: contracts\..*owns shop_api, whose logs the portal cannot read/,
    ],
    [
      [{ ...owned('stock'), metadata: { name: 'stock' } }],
      /names this person as the owner of 1 more/,
    ],
  ])(
    'hides no app of the person in the answer to a wrong name',
    async (entities, message) => {
      const refused = read(depsWith({ entities }), 'typo');

      await expect(refused).rejects.toThrow(message);
      await expect(refused).rejects.not.toThrow(/owns no app|If none does/);
      await expect(refused).rejects.toThrow(
        /If the app they mean is none of these, it belongs to someone else: they ask its owner\.$/,
      );
    },
  );

  it('says how many apps of the person it does not list', async () => {
    const entities = Array.from({ length: 33 }, (_, index) =>
      owned(`shop-${index + 10}`),
    );

    await expect(read(depsWith({ entities }), 'typo')).rejects.toThrow(
      /are: shop-10, .*, shop-39, and 3 more\./,
    );
  });

  it('names no app that only another repository gives to the person', async () => {
    const stranger = owned('call-me-now');
    stranger.metadata.annotations = {
      [LOCATION]: `${ROOT}/contracts/-/blob/main/a.yaml`,
    };

    await expect(
      read(depsWith({ entities: [stranger] }), 'typo'),
    ).rejects.not.toThrow(/call-me-now/);
  });

  it.each(['System', 'Component'])(
    'says which kind of entity it looked for when a person owns no %s',
    async entityKind => {
      await expect(
        read(depsWith({ entities: [], entityKind })),
      ).rejects.toThrow(
        `This person owns no ${entityKind} in the catalog namespace default, and in this portal an app is one.`,
      );
    },
  );

  describe('when each app is a Component of the catalog', () => {
    const entityKind = 'Component';
    const alone = (name: string, owner?: string): Entity => ({
      ...owned(name, owner),
      kind: 'Component',
    });

    it.each(['shop', 'component:default/shop'])(
      'lets the owner in by the name %p, and its only piece is itself',
      async name => {
        const deps = depsWith({
          entities: [alone('shop'), component('shop-back', 'shop')],
          entityKind,
        });

        await expect(read(deps, name)).resolves.toMatchObject({
          name: 'shop',
          appRef: 'component:default/shop',
          access: 'owner',
          pieces: [{ name: 'shop', componentRef: 'component:default/shop' }],
        });
      },
    );

    it('refuses another person, and names the Components that are theirs', async () => {
      const deps = depsWith({
        entities: [
          alone('shop', 'user:default/john'),
          alone('contracts'),
          owned('old'),
        ],
        entityKind,
      });

      await expect(read(deps)).rejects.toThrow(
        /does not own "shop".*The apps of this person are: contracts\./,
      );
    });

    it('finds nothing by the reference of a System', async () => {
      const deps = depsWith({ entities: [owned('shop')], entityKind });

      await expect(read(deps, 'system:default/shop')).rejects.toThrow(
        /no app with the name/,
      );
    });
  });

  it('knows every piece of an app that has many', async () => {
    const deps = depsWith({
      entities: [
        owned('shop'),
        ...Array.from({ length: 12 }, (_, index) =>
          component(`shop-p${index}`, 'shop'),
        ),
      ],
    });

    expect((await read(deps)).pieces).toHaveLength(12);
  });

  it('leaves out a piece that another repository declares', async () => {
    const deps = depsWith({
      entities: [
        owned('shop'),
        component('shop-back', 'shop'),
        component('Shop.api_2', 'shop'),
        component('evil', 'shop', `${ROOT}/contracts/-/blob/main/a.yaml`),
      ],
    });

    await expect(read(deps)).resolves.toMatchObject({
      pieces: [{ name: 'back' }, { name: 'Shop.api_2' }],
      fromElsewhere: 1,
    });
  });
});
