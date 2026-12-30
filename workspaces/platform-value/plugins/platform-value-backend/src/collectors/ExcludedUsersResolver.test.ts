import { mockServices } from '@backstage/backend-test-utils';
import { Entity } from '@backstage/catalog-model';
import { CatalogService } from '@backstage/plugin-catalog-node';
import { catalogServiceMock } from '@backstage/plugin-catalog-node/testUtils';
import { CatalogExcludedUsers } from './ExcludedUsersResolver';

const SIGNAL = new AbortController().signal;

function user(name: string, groups: string[] = []): Entity {
  return {
    apiVersion: 'backstage.io/v1alpha1',
    kind: 'User',
    metadata: { name, namespace: 'default' },
    spec: { profile: { displayName: name } },
    relations: groups.map(group => ({
      type: 'memberOf',
      targetRef: `group:default/${group}`,
      target: { kind: 'group', namespace: 'default', name: group },
    })),
  };
}

function resolver(options: {
  entities?: Entity[];
  catalog?: CatalogService;
  excludedUsers?: string[];
  excludedGroups?: string[];
}) {
  return new CatalogExcludedUsers({
    auth: mockServices.auth(),
    catalog:
      options.catalog ?? catalogServiceMock({ entities: options.entities }),
    excludedUsers: options.excludedUsers ?? [],
    excludedGroups: options.excludedGroups ?? [],
  });
}

describe('CatalogExcludedUsers', () => {
  it('returns the excluded users and the current members of the excluded groups, in lowercase', async () => {
    const users = await resolver({
      entities: [
        user('Ana', ['platform-team']),
        user('carla', ['platform-admins']),
        user('bob'),
      ],
      excludedUsers: ['user:default/Bot'],
      excludedGroups: [
        'group:default/platform-team',
        'group:default/platform-admins',
      ],
    }).resolve(SIGNAL);

    expect([...users].sort()).toEqual([
      'user:default/ana',
      'user:default/bot',
      'user:default/carla',
    ]);
  });

  it('fails when an excluded group has no members, so a renamed group does not stop excluding in silence', async () => {
    await expect(
      resolver({
        entities: [user('ana', ['platform-team'])],
        excludedGroups: [
          'group:default/platform-team',
          'group:default/old-name',
        ],
      }).resolve(SIGNAL),
    ).rejects.toThrow(
      'the excluded group group:default/old-name has no members in the catalog',
    );
  });

  it('leaves the members of a sub-group in the count, until the sub-group is listed', async () => {
    const entities: Entity[] = [
      {
        apiVersion: 'backstage.io/v1alpha1',
        kind: 'Group',
        metadata: { name: 'platform-tools', namespace: 'default' },
        spec: { type: 'team', parent: 'platform-team', children: [] },
        relations: [
          { type: 'childOf', targetRef: 'group:default/platform-team' },
        ],
      },
      user('ana', ['platform-team']),
      user('carla', ['platform-tools']),
    ];

    const parentOnly = await resolver({
      entities,
      excludedGroups: ['group:default/platform-team'],
    }).resolve(SIGNAL);
    const both = await resolver({
      entities,
      excludedGroups: [
        'group:default/platform-team',
        'group:default/platform-tools',
      ],
    }).resolve(SIGNAL);

    expect([...parentOnly]).toEqual(['user:default/ana']);
    expect([...both].sort()).toEqual([
      'user:default/ana',
      'user:default/carla',
    ]);
  });

  it('reads nothing from the catalog when no group is excluded', async () => {
    const catalog = catalogServiceMock.mock();
    const users = await resolver({
      catalog,
      excludedUsers: ['user:default/bot'],
    }).resolve(SIGNAL);

    expect([...users]).toEqual(['user:default/bot']);
    expect(catalog.getEntities).not.toHaveBeenCalled();
  });

  it('stops once the signal aborts while the catalog does not answer', async () => {
    const catalog = Object.assign(catalogServiceMock({ entities: [] }), {
      getEntities: () => new Promise<never>(() => {}),
    }) as CatalogService;
    const controller = new AbortController();

    const resolving = resolver({
      catalog,
      excludedGroups: ['group:default/platform-team'],
    }).resolve(controller.signal);
    controller.abort();

    await expect(resolving).rejects.toThrow(/aborted/);
  });
});
