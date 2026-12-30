import { mockCredentials, mockServices } from '@backstage/backend-test-utils';
import { ScmIntegrations } from '@backstage/integration';
import { catalogServiceMock } from '@backstage/plugin-catalog-node/testUtils';
import { resolveEntity } from './resolveEntity';

const creds = mockCredentials.user('user:default/alice');
const entity = (extra: any) => ({
  apiVersion: 'backstage.io/v1alpha1',
  kind: 'Resource',
  metadata: {
    name: 'box',
    namespace: 'default',
    annotations: {
      'gitlab.com/project-slug': 'group/box',
      'backstage.io/source-location':
        'url:https://gitlab.example.com/group/box',
      ...(extra.annotations ?? {}),
    },
  },
  spec: {
    type: 'virtual-machine',
    owner: extra.owner ?? 'group:default/team-a',
  },
});

// The GitLabs of the portal, each with a token unless it is named in `withoutToken`.
const gitlabs = (hosts: string[], withoutToken: string[] = []) =>
  ScmIntegrations.fromConfig(
    mockServices.rootConfig({
      data: {
        integrations: {
          gitlab: [...hosts, ...withoutToken].map(host => ({
            host,
            apiBaseUrl: `https://${host}/api/v4`,
            ...(hosts.includes(host) ? { token: 't' } : {}),
          })),
        },
      },
    }),
  );
const integrations = gitlabs(['gitlab.example.com']);

describe('resolveEntity', () => {
  it('derives host, slug and normalized owner', async () => {
    const catalog = catalogServiceMock({
      entities: [entity({ owner: 'team-a' })],
    });
    const r = await resolveEntity(
      catalog,
      creds,
      {
        namespace: 'default',
        kind: 'resource',
        name: 'box',
      },
      integrations,
    );
    expect(r).toEqual({
      entityRef: 'resource:default/box',
      host: 'gitlab.example.com',
      projectSlug: 'group/box',
      ownerRef: 'group:default/team-a',
    });
  });
  it('reads an owner without a namespace as one of the namespace of the entity, as the catalog does', async () => {
    const e = entity({ owner: 'team-a' });
    e.metadata.namespace = 'apps';
    const catalog = catalogServiceMock({ entities: [e] });
    const r = await resolveEntity(
      catalog,
      creds,
      {
        namespace: 'apps',
        kind: 'resource',
        name: 'box',
      },
      integrations,
    );
    expect(r.ownerRef).toBe('group:apps/team-a');
  });
  it('keeps the namespace that the owner names', async () => {
    const e = entity({ owner: 'group:default/team-a' });
    e.metadata.namespace = 'apps';
    const catalog = catalogServiceMock({ entities: [e] });
    const r = await resolveEntity(
      catalog,
      creds,
      {
        namespace: 'apps',
        kind: 'resource',
        name: 'box',
      },
      integrations,
    );
    expect(r.ownerRef).toBe('group:default/team-a');
  });
  it('resolves an entity without an owner, and says that it has none', async () => {
    const e = entity({});
    delete (e.spec as any).owner;
    const catalog = catalogServiceMock({ entities: [e] });
    const r = await resolveEntity(
      catalog,
      creds,
      {
        namespace: 'default',
        kind: 'resource',
        name: 'box',
      },
      integrations,
    );
    expect(r).toMatchObject({ projectSlug: 'group/box' });
    expect(r.ownerRef).toBeUndefined();
  });
  it('404s when the entity does not exist', async () => {
    const catalog = catalogServiceMock({ entities: [] });
    await expect(
      resolveEntity(
        catalog,
        creds,
        {
          namespace: 'default',
          kind: 'resource',
          name: 'nope',
        },
        integrations,
      ),
    ).rejects.toThrow(/not found/i);
  });
  it('400s without the project-slug annotation', async () => {
    const e = entity({});
    delete e.metadata.annotations['gitlab.com/project-slug'];
    const catalog = catalogServiceMock({ entities: [e] });
    await expect(
      resolveEntity(
        catalog,
        creds,
        {
          namespace: 'default',
          kind: 'resource',
          name: 'box',
        },
        integrations,
      ),
    ).rejects.toThrow(/gitlab.com\/project-slug/);
  });
});

describe('the GitLab of the entity', () => {
  const params = { namespace: 'default', kind: 'resource', name: 'box' };
  const resolveWith = (
    annotations: Record<string, string | undefined>,
    scm: ScmIntegrations,
  ) => {
    const e = entity({ annotations });
    for (const [key, value] of Object.entries(annotations)) {
      if (value === undefined) delete e.metadata.annotations[key];
    }
    return resolveEntity(
      catalogServiceMock({ entities: [e] }),
      creds,
      params,
      scm,
    );
  };
  const readFromFile = {
    'backstage.io/source-location': undefined,
    'backstage.io/managed-by-location': 'file:/examples/entities.yaml',
  };

  it('is the one of the catalog address, when it is configured', async () => {
    const scm = gitlabs(['gitlab.example.com', 'gitlab.example.org']);
    await expect(
      resolveWith(
        {
          'backstage.io/source-location':
            'url:https://gitlab.example.org/group/box/-/tree/main/',
        },
        scm,
      ),
    ).resolves.toMatchObject({ host: 'gitlab.example.org' });
  });

  it.each([
    ['a file', readFromFile],
    [
      'an address of another service',
      {
        'backstage.io/source-location': 'url:https://git.example.com/group/box',
      },
    ],
    [
      'an address that is not a URL',
      { 'backstage.io/source-location': 'url:nowhere' },
    ],
  ])('is the only one with a token, for %s', async (_, annotations) => {
    await expect(
      resolveWith(annotations, gitlabs(['gitlab.example.com'])),
    ).resolves.toMatchObject({ host: 'gitlab.example.com' });
    await expect(
      resolveWith(
        annotations,
        gitlabs(['gitlab.example.com'], ['gitlab.example.org']),
      ),
    ).resolves.toMatchObject({ host: 'gitlab.example.com' });
  });

  it('is gitlab.com for an address there, also when only another one has a token', async () => {
    await expect(
      resolveWith(
        { 'backstage.io/source-location': 'url:https://gitlab.com/group/box' },
        gitlabs(['gitlab.example.com']),
      ),
    ).resolves.toMatchObject({ host: 'gitlab.com' });
  });

  it('is not chosen among several with a token: the error asks for the address', async () => {
    await expect(
      resolveWith(readFromFile, gitlabs(['gitlab.com', 'gitlab.example.com'])),
    ).rejects.toThrow(
      'Entity resource:default/box does not say which GitLab has group/box: set backstage.io/source-location to the address of the repository',
    );
  });

  it('names the missing key when none has a token', async () => {
    await expect(
      resolveWith(readFromFile, gitlabs([], ['gitlab.example.com'])),
    ).rejects.toThrow('integrations.gitlab[].token');
  });
});
