import { mockCredentials, mockServices } from '@backstage/backend-test-utils';
import { ScmIntegrations } from '@backstage/integration';
import { catalogServiceMock } from '@backstage/plugin-catalog-node/testUtils';
import { AuthorizeResult } from '@backstage/plugin-permission-common';
import {
  gitlabPipelinePlayPermission,
  gitlabPipelineReadAllPermission,
  gitlabPipelineReadPermission,
} from '@veecode-platform/gitlab-pipelines-common';
import { createAuthorizer } from './authorize';

const entity = {
  apiVersion: 'backstage.io/v1alpha1',
  kind: 'Resource',
  metadata: {
    name: 'box',
    namespace: 'default',
    annotations: {
      'gitlab.com/project-slug': 'g/box',
      'backstage.io/source-location': 'url:https://gitlab.example.com/g/box',
    },
  },
  spec: { type: 'vm', owner: 'group:default/team-a' },
};
const req = () =>
  ({
    params: { namespace: 'default', kind: 'resource', name: 'box' },
    headers: {
      authorization: mockCredentials.user.header('user:default/alice'),
    },
  } as any);

const integrations = ScmIntegrations.fromConfig(
  mockServices.rootConfig({
    data: {
      integrations: {
        gitlab: [
          {
            host: 'gitlab.example.com',
            token: 't',
            apiBaseUrl: 'https://gitlab.example.com/api/v4',
          },
        ],
      },
    },
  }),
);

// grants: the permission names the RBAC answers ALLOW for, or 'all'.
function build(
  opts: {
    grants?: string[] | 'all';
    groups?: string[];
    permissionsEnabled?: boolean;
    readAll?: boolean;
    catalogEntity?: any;
  } = {},
) {
  const grants = opts.grants ?? 'all';
  const permissions = mockServices.permissions.mock({
    authorize: async reqs =>
      reqs.map(r => ({
        result:
          grants === 'all' || grants.includes(r.permission.name)
            ? AuthorizeResult.ALLOW
            : AuthorizeResult.DENY,
      })) as any,
  });
  const userInfo = mockServices.userInfo.mock({
    getUserInfo: async () => ({
      userEntityRef: 'user:default/alice',
      ownershipEntityRefs: [
        'user:default/alice',
        ...(opts.groups ?? ['group:default/team-a']),
      ],
    }),
  });
  const { authorize, authorizeRead } = createAuthorizer({
    httpAuth: mockServices.httpAuth(),
    userInfo,
    permissions,
    catalog: catalogServiceMock({ entities: [opts.catalogEntity ?? entity] }),
    integrations,
    permissionsEnabled: opts.permissionsEnabled ?? true,
    readAll: opts.readAll ?? true,
  });
  return { authorize, authorizeRead, permissions };
}

describe('authorize funnel (writes)', () => {
  it('allows the owner with permission and passes resourceRef', async () => {
    const { authorize, permissions } = build();
    const ctx = await authorize(req(), gitlabPipelinePlayPermission);
    expect(ctx).toMatchObject({
      entityRef: 'resource:default/box',
      host: 'gitlab.example.com',
      projectSlug: 'g/box',
      userEntityRef: 'user:default/alice',
    });
    expect(permissions.authorize).toHaveBeenCalledWith(
      [
        {
          permission: gitlabPipelinePlayPermission,
          resourceRef: 'resource:default/box',
        },
      ],
      expect.anything(),
    );
  });
  it('denies when RBAC denies', async () => {
    const { authorize } = build({ grants: [] });
    await expect(
      authorize(req(), gitlabPipelinePlayPermission),
    ).rejects.toThrow(/not allowed/i);
  });
  it('denies a non-owner even when RBAC allows', async () => {
    const { authorize } = build({ groups: ['group:default/team-b'] });
    await expect(
      authorize(req(), gitlabPipelinePlayPermission),
    ).rejects.toThrow(/owner/i);
  });
  it('refuses a non-owner who holds read-all on a write', async () => {
    const { authorize, permissions } = build({
      grants: ['gitlab.pipeline.read.all'],
      groups: ['group:default/team-b'],
    });
    await expect(
      authorize(req(), gitlabPipelinePlayPermission),
    ).rejects.toThrow(/not allowed/i);
    expect(permissions.authorize).not.toHaveBeenCalledWith(
      [
        expect.objectContaining({
          permission: gitlabPipelineReadAllPermission,
        }),
      ],
      expect.anything(),
    );
  });
  it('refuses the owner who holds read-all but not the write permission', async () => {
    const { authorize } = build({
      grants: ['gitlab.pipeline.read', 'gitlab.pipeline.read.all'],
    });
    await expect(
      authorize(req(), gitlabPipelinePlayPermission),
    ).rejects.toThrow(/not allowed/i);
  });
  it('refuses the group of the same name in the default namespace', async () => {
    const inApps = {
      ...entity,
      metadata: { ...entity.metadata, namespace: 'apps' },
      spec: { type: 'vm', owner: 'team-a' },
    };
    const r = req();
    r.params.namespace = 'apps';
    await expect(
      build({ catalogEntity: inApps }).authorize(
        r,
        gitlabPipelinePlayPermission,
      ),
    ).rejects.toThrow(/owner/i);
    await expect(
      build({ catalogEntity: inApps, groups: ['group:apps/team-a'] }).authorize(
        r,
        gitlabPipelinePlayPermission,
      ),
    ).resolves.toMatchObject({ entityRef: 'resource:apps/box' });
  });
  it('refuses a write on an entity without an owner', async () => {
    const { authorize } = build({
      catalogEntity: { ...entity, spec: { type: 'vm' } },
    });
    await expect(
      authorize(req(), gitlabPipelinePlayPermission),
    ).rejects.toThrow(/has no spec.owner/);
  });
  it('rejects service credentials', async () => {
    const { authorize } = build();
    const r = req();
    r.headers.authorization = mockCredentials.service.header({
      onBehalfOf: mockCredentials.service(),
      targetPluginId: 'test',
    });
    await expect(authorize(r, gitlabPipelinePlayPermission)).rejects.toThrow(
      /does not allow 'service'/,
    );
  });
});

describe('authorize funnel (reads)', () => {
  it('lets the owner read with gitlab.pipeline.read and no read-all', async () => {
    const { authorizeRead, permissions } = build({
      grants: ['gitlab.pipeline.read'],
    });
    const ctx = await authorizeRead(req());
    expect(ctx).toMatchObject({
      entityRef: 'resource:default/box',
      userEntityRef: 'user:default/alice',
    });
    expect(permissions.authorize).toHaveBeenCalledWith(
      [
        {
          permission: gitlabPipelineReadPermission,
          resourceRef: 'resource:default/box',
        },
      ],
      expect.anything(),
    );
  });
  it('lets a non-owner read with read-all, with no entity-level check', async () => {
    const { authorizeRead, permissions } = build({
      grants: ['gitlab.pipeline.read.all'],
      groups: ['group:default/team-b'],
    });
    const ctx = await authorizeRead(req());
    expect(ctx).toMatchObject({
      entityRef: 'resource:default/box',
      host: 'gitlab.example.com',
      projectSlug: 'g/box',
      userEntityRef: 'user:default/alice',
    });
    expect(permissions.authorize).toHaveBeenCalledWith(
      [{ permission: gitlabPipelineReadAllPermission }],
      expect.anything(),
    );
  });
  it('lets read-all read an entity without an owner, and nobody else', async () => {
    const ownerless = { ...entity, spec: { type: 'vm' } };
    await expect(
      build({
        catalogEntity: ownerless,
        grants: ['gitlab.pipeline.read.all'],
      }).authorizeRead(req()),
    ).resolves.toMatchObject({ projectSlug: 'g/box' });
    await expect(
      build({
        catalogEntity: ownerless,
        grants: ['gitlab.pipeline.read'],
      }).authorizeRead(req()),
    ).rejects.toThrow(/has no spec.owner/);
  });
  it('refuses a non-owner without read-all', async () => {
    const { authorizeRead } = build({
      grants: ['gitlab.pipeline.read'],
      groups: ['group:default/team-b'],
    });
    await expect(authorizeRead(req())).rejects.toThrow(/owner/i);
  });
  it('refuses an owner who has neither read nor read-all', async () => {
    const { authorizeRead } = build({ grants: [] });
    await expect(authorizeRead(req())).rejects.toThrow(/not allowed/i);
  });
  it('refuses a non-owner with read-all when the permission framework is off', async () => {
    const { authorizeRead, permissions } = build({
      grants: 'all',
      permissionsEnabled: false,
      groups: ['group:default/team-b'],
    });
    await expect(authorizeRead(req())).rejects.toThrow(/owner/i);
    expect(permissions.authorize).not.toHaveBeenCalledWith(
      [{ permission: gitlabPipelineReadAllPermission }],
      expect.anything(),
    );
  });
  it('refuses a non-owner with read-all, and does not check it, when gitlabPipelines.readAll is off', async () => {
    const { authorizeRead, permissions } = build({
      grants: 'all',
      readAll: false,
      groups: ['group:default/team-b'],
    });
    await expect(authorizeRead(req())).rejects.toThrow(/owner/i);
    expect(permissions.authorize).not.toHaveBeenCalledWith(
      [{ permission: gitlabPipelineReadAllPermission }],
      expect.anything(),
    );
  });
  it('does not honour read-all alone when the permission framework is off', async () => {
    const { authorizeRead } = build({
      grants: ['gitlab.pipeline.read.all'],
      permissionsEnabled: false,
      groups: ['group:default/team-b'],
    });
    await expect(authorizeRead(req())).rejects.toThrow(/not allowed/i);
  });
  it('still lets the owner read when the permission framework is off', async () => {
    const { authorizeRead } = build({
      grants: 'all',
      permissionsEnabled: false,
    });
    await expect(authorizeRead(req())).resolves.toMatchObject({
      userEntityRef: 'user:default/alice',
    });
  });
  it('rejects service credentials', async () => {
    const { authorizeRead } = build();
    const r = req();
    r.headers.authorization = mockCredentials.service.header({
      onBehalfOf: mockCredentials.service(),
      targetPluginId: 'test',
    });
    await expect(authorizeRead(r)).rejects.toThrow(/does not allow 'service'/);
  });
});
