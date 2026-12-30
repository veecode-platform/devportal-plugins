import {
  coreServices,
  createServiceFactory,
} from '@backstage/backend-plugin-api';
import {
  mockCredentials,
  mockServices,
  startTestBackend,
} from '@backstage/backend-test-utils';
import { catalogServiceMock } from '@backstage/plugin-catalog-node/testUtils';
import { AuthorizeResult } from '@backstage/plugin-permission-common';
import { rest } from 'msw';
import { setupServer } from 'msw/node';
import request from 'supertest';
import { gitlabPipelinesPlugin } from './plugin';

const server = setupServer();
beforeAll(() =>
  server.listen({
    onUnhandledRequest: req => {
      // A refused request must never reach GitLab; an unhandled GitLab call fails the test.
      if (req.url.host === 'gitlab.example.com') {
        throw new Error(`Unhandled GitLab request: ${req.method} ${req.url}`);
      }
    },
  }),
);
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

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
const base = 'https://gitlab.example.com/api/v4/projects/g%2Fbox';
const url = (p: string) =>
  `/api/gitlab-pipelines/entities/default/resource/box${p}`;
const auth = {
  authorization: mockCredentials.user.header('user:default/alice'),
};

// The permission service the portal would answer with. `grants: 'all'` mirrors
// the framework being off, where Backstage answers ALLOW to every request, and a
// policy that allows everything. `readAll` is gitlabPipelines.readAll.
async function backend(opts: {
  grants: string[] | 'all';
  groups?: string[];
  permissionsEnabled: boolean;
  readAll?: boolean | 'unset';
}) {
  const readAll = opts.readAll ?? true;
  const logger = mockServices.logger.mock();
  const permissions = mockServices.permissions.mock({
    authorize: async reqs =>
      reqs.map(r => ({
        result:
          opts.grants === 'all' || opts.grants.includes(r.permission.name)
            ? AuthorizeResult.ALLOW
            : AuthorizeResult.DENY,
      })) as any,
  });
  const { server: app } = await startTestBackend({
    features: [
      gitlabPipelinesPlugin,
      mockServices.rootConfig.factory({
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
          ...(opts.permissionsEnabled ? { permission: { enabled: true } } : {}),
          ...(readAll === 'unset' ? {} : { gitlabPipelines: { readAll } }),
        },
      }),
      catalogServiceMock.factory({ entities: [entity] }),
      mockServices.httpAuth.factory({
        defaultCredentials: mockCredentials.none(),
      }),
      createServiceFactory({
        service: coreServices.userInfo,
        deps: {},
        factory: () =>
          mockServices.userInfo({
            userEntityRef: 'user:default/alice',
            ownershipEntityRefs: [
              'user:default/alice',
              ...(opts.groups ?? ['group:default/team-a']),
            ],
          }),
      }),
      permissions.factory,
      logger.factory,
    ],
  });
  return Object.assign(app, { logger });
}

const nonOwner = ['group:default/team-b'];

// Every read route of router.ts, with the GitLab answers it needs.
const READ_ROUTES = [
  '/branches',
  '/pipelines?ref=main',
  '/pipelines/1',
  '/pipelines/1/jobs',
  '/teardowns',
];
// Every write route of router.ts, each with its own permission.
const WRITE_ROUTES: Array<{ path: string; body?: unknown }> = [
  { path: '/pipelines', body: { ref: 'main', variables: [] } },
  { path: '/pipelines/1/retry' },
  { path: '/pipelines/1/cancel' },
  { path: '/jobs/5/play', body: { variables: [] } },
  { path: '/jobs/5/retry' },
  { path: '/jobs/5/cancel' },
];

function gitlabReads() {
  server.use(
    rest.get(`${base}/repository/branches`, (_r, res, ctx) =>
      res(ctx.json([{ name: 'main', default: true, protected: true }])),
    ),
    rest.get(`${base}/pipelines`, (_r, res, ctx) =>
      res(
        ctx.json([
          {
            id: 1,
            project_id: 9,
            ref: 'main',
            sha: 'a',
            status: 'success',
            source: 'push',
            web_url: 'u',
            created_at: 'c',
            updated_at: 'u2',
          },
        ]),
      ),
    ),
    rest.get(`${base}/pipelines/1`, (_r, res, ctx) =>
      res(
        ctx.json({
          id: 1,
          project_id: 9,
          ref: 'main',
          sha: 'a',
          status: 'success',
          source: 'push',
          web_url: 'u',
          created_at: 'c',
          updated_at: 'u2',
        }),
      ),
    ),
    rest.get(`${base}/pipelines/1/jobs`, (_r, res, ctx) =>
      res(
        ctx.json([
          {
            id: 5,
            name: 'apply',
            stage: 'apply',
            status: 'success',
            allow_failure: false,
            web_url: 'u',
          },
        ]),
      ),
    ),
  );
}

describe('read routes with gitlab.pipeline.read.all', () => {
  it('lets a non-owner who holds read-all read every read route', async () => {
    gitlabReads();
    const app = await backend({
      grants: ['gitlab.pipeline.read.all'],
      groups: nonOwner,
      permissionsEnabled: true,
    });
    for (const path of READ_ROUTES) {
      const res = await request(app).get(url(path)).set(auth);
      expect({ path, status: res.status }).toEqual({ path, status: 200 });
    }
  });

  it('keeps the owner reading with gitlab.pipeline.read and without read-all', async () => {
    gitlabReads();
    const app = await backend({
      grants: ['gitlab.pipeline.read'],
      permissionsEnabled: true,
    });
    for (const path of READ_ROUTES) {
      const res = await request(app).get(url(path)).set(auth);
      expect({ path, status: res.status }).toEqual({ path, status: 200 });
    }
  });

  it('refuses a non-owner with read-all on every read route when the permission framework is off', async () => {
    const app = await backend({
      grants: 'all',
      groups: nonOwner,
      permissionsEnabled: false,
    });
    for (const path of READ_ROUTES) {
      const res = await request(app).get(url(path)).set(auth);
      expect({ path, status: res.status }).toEqual({ path, status: 403 });
    }
  });

  it('refuses a non-owner who holds only read-all when the permission framework is off, even if the service answers ALLOW', async () => {
    const app = await backend({
      grants: ['gitlab.pipeline.read.all'],
      groups: nonOwner,
      permissionsEnabled: false,
    });
    const res = await request(app).get(url('/pipelines?ref=main')).set(auth);
    expect(res.status).toBe(403);
  });

  it.each(['unset', false] as const)(
    'refuses a non-owner with read-all on every read route when gitlabPipelines.readAll is %s',
    async readAll => {
      const app = await backend({
        grants: 'all',
        groups: nonOwner,
        permissionsEnabled: true,
        readAll,
      });
      for (const path of READ_ROUTES) {
        const res = await request(app).get(url(path)).set(auth);
        expect({ path, status: res.status }).toEqual({ path, status: 403 });
      }
    },
  );

  it('lets the owner read when gitlabPipelines.readAll is not set', async () => {
    gitlabReads();
    const app = await backend({
      grants: ['gitlab.pipeline.read'],
      permissionsEnabled: true,
      readAll: 'unset',
    });
    for (const path of READ_ROUTES) {
      const res = await request(app).get(url(path)).set(auth);
      expect({ path, status: res.status }).toEqual({ path, status: 200 });
    }
  });

  it('lets the owner read when the permission framework is off', async () => {
    gitlabReads();
    const app = await backend({ grants: 'all', permissionsEnabled: false });
    const res = await request(app).get(url('/pipelines?ref=main')).set(auth);
    expect(res.status).toBe(200);
  });

  it('refuses service credentials on every read route', async () => {
    const app = await backend({ grants: 'all', permissionsEnabled: true });
    const service = {
      authorization: mockCredentials.service.header({
        onBehalfOf: mockCredentials.service(),
        targetPluginId: 'gitlab-pipelines',
      }),
    };
    for (const path of READ_ROUTES) {
      const res = await request(app).get(url(path)).set(service);
      expect({ path, status: res.status }).toEqual({ path, status: 403 });
    }
  });
});

describe('write routes with gitlab.pipeline.read.all', () => {
  it.each(WRITE_ROUTES)(
    'refuses a non-owner with read-all on POST $path',
    async ({ path, body }) => {
      const app = await backend({
        grants: ['gitlab.pipeline.read.all'],
        groups: nonOwner,
        permissionsEnabled: true,
      });
      const res = await request(app)
        .post(url(path))
        .set(auth)
        .send(body ?? {});
      expect(res.status).toBe(403);
    },
  );

  it.each(WRITE_ROUTES)(
    'refuses the owner with read-all but no write permission on POST $path',
    async ({ path, body }) => {
      const app = await backend({
        grants: ['gitlab.pipeline.read', 'gitlab.pipeline.read.all'],
        permissionsEnabled: true,
      });
      const res = await request(app)
        .post(url(path))
        .set(auth)
        .send(body ?? {});
      expect(res.status).toBe(403);
    },
  );
});

describe('the startup log about gitlabPipelines.readAll', () => {
  const about = (logger: ReturnType<typeof mockServices.logger.mock>) => ({
    info: logger.info.mock.calls.filter(([m]) => /readAll/.test(m)),
    warn: logger.warn.mock.calls.filter(([m]) => /readAll/.test(m)),
  });

  it('says that the setting has no effect without the permission framework', async () => {
    const { logger } = await backend({
      grants: 'all',
      permissionsEnabled: false,
      readAll: true,
    });
    expect(about(logger)).toEqual({
      info: [],
      warn: [[expect.stringMatching(/no effect.*permission\.enabled/)]],
    });
  });

  it('names the setting when it is not set and the permission framework is on', async () => {
    const { logger } = await backend({
      grants: 'all',
      permissionsEnabled: true,
      readAll: 'unset',
    });
    expect(about(logger)).toEqual({
      info: [[expect.stringMatching(/not set.*gitlab\.pipeline\.read\.all/)]],
      warn: [],
    });
  });

  it.each([
    { permissionsEnabled: true, readAll: true },
    { permissionsEnabled: true, readAll: false },
    { permissionsEnabled: false, readAll: false },
    { permissionsEnabled: false, readAll: 'unset' },
  ] as const)('says nothing with %j', async settings => {
    const { logger } = await backend({ grants: 'all', ...settings });
    expect(about(logger)).toEqual({ info: [], warn: [] });
  });
});
