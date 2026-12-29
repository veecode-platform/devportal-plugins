import {
  mockCredentials,
  mockServices,
  startTestBackend,
} from '@backstage/backend-test-utils';
import { catalogServiceMock } from '@backstage/plugin-catalog-node/testUtils';
import { rest } from 'msw';
import { setupServer } from 'msw/node';
import request from 'supertest';
import { gitlabPipelinesPlugin } from './plugin';

const gitlabRequests: string[] = [];
const server = setupServer(
  rest.get('https://:host/api/v4/projects/:slug/pipelines', (req, res, ctx) => {
    gitlabRequests.push(req.url.host);
    return res(ctx.json([]));
  }),
);
beforeAll(() => server.listen({ onUnhandledRequest: 'bypass' }));
beforeEach(() => gitlabRequests.splice(0));
afterAll(() => server.close());

// Read from a file, so the catalog has no address of its repository.
const entity = {
  apiVersion: 'backstage.io/v1alpha1',
  kind: 'Resource',
  metadata: {
    name: 'box',
    namespace: 'default',
    annotations: {
      'gitlab.com/project-slug': 'g/box',
      'backstage.io/managed-by-location': 'file:/examples/entities.yaml',
    },
  },
  spec: { type: 'vm', owner: 'user:default/alice' },
};

async function readPipelines(hosts: string[]) {
  const { server: app } = await startTestBackend({
    features: [
      gitlabPipelinesPlugin,
      mockServices.rootConfig.factory({
        data: {
          integrations: {
            gitlab: hosts.map(host => ({
              host,
              token: 't',
              apiBaseUrl: `https://${host}/api/v4`,
            })),
          },
        },
      }),
      catalogServiceMock.factory({ entities: [entity] }),
    ],
  });
  return request(app)
    .get('/api/gitlab-pipelines/entities/default/resource/box/pipelines')
    .set({ authorization: mockCredentials.user.header('user:default/alice') });
}

describe('the GitLab of an entity without a repository address', () => {
  it('is the only one that the portal has a token for', async () => {
    const res = await readPipelines(['gitlab.example.com']);
    expect(res.status).toBe(200);
    expect(gitlabRequests).toEqual(['gitlab.example.com']);
  });

  it('is an error that asks for the address when there are several', async () => {
    const res = await readPipelines(['gitlab.com', 'gitlab.example.com']);
    expect(res.status).toBe(400);
    expect(res.body.error.message).toContain('backstage.io/source-location');
    expect(gitlabRequests).toEqual([]);
  });
});
