import { startTestBackend } from '@backstage/backend-test-utils';
import { catalogServiceMock } from '@backstage/plugin-catalog-node/testUtils';
import request from 'supertest';
import { githubWorkflowBackendPlugin } from './plugin';
import { mockGithubWorkflowsServiceFactory } from './services/mockServiceFactory';

const catalogFactory = catalogServiceMock.factory({
  entities: [
    {
      apiVersion: 'backstage.io/v1alpha1',
      kind: 'Component',
      metadata: {
        name: 'repo',
        annotations: { 'github.com/project-slug': 'org/repo' },
      },
    },
  ],
});

describe('githubWorkflowBackendPlugin', () => {
  it('starts up and serves the workflows endpoint', async () => {
    const { server } = await startTestBackend({
      features: [
        githubWorkflowBackendPlugin,
        mockGithubWorkflowsServiceFactory,
        catalogFactory,
      ],
    });

    const res = await request(server)
      .get('/api/github-workflow-backend/workflows')
      .query({
        hostname: 'github.com',
        githubRepoSlug: 'org/repo',
        branch: 'main',
      });

    expect(res.status).toBe(200);
    expect(Array.isArray(res.body)).toBe(true);
    expect(res.body.length).toBeGreaterThan(0);
    expect(res.body[0].workflow.name).toBe('CI Build');
  });

  it('serves the branches endpoint', async () => {
    const { server } = await startTestBackend({
      features: [
        githubWorkflowBackendPlugin,
        mockGithubWorkflowsServiceFactory,
        catalogFactory,
      ],
    });

    const res = await request(server)
      .get('/api/github-workflow-backend/branches')
      .query({
        hostname: 'github.com',
        githubRepoSlug: 'org/repo',
      });

    expect(res.status).toBe(200);
    expect(Array.isArray(res.body)).toBe(true);
    expect(res.body[0].name).toBe('main');
  });

  it('refuses a repository that is not in the catalog', async () => {
    const { server } = await startTestBackend({
      features: [
        githubWorkflowBackendPlugin,
        mockGithubWorkflowsServiceFactory,
        catalogFactory,
      ],
    });

    const res = await request(server)
      .get('/api/github-workflow-backend/branches')
      .query({ hostname: 'github.com', githubRepoSlug: 'org/other' });

    expect(res.status).toBe(403);
  });

  it('lists its permissions for permission policies', async () => {
    const { server } = await startTestBackend({
      features: [
        githubWorkflowBackendPlugin,
        mockGithubWorkflowsServiceFactory,
        catalogFactory,
      ],
    });

    const res = await request(server).get(
      '/api/github-workflow-backend/.well-known/backstage/permissions/metadata',
    );

    expect(res.status).toBe(200);
    expect(
      res.body.permissions.map((p: any) => [p.name, p.attributes.action]),
    ).toEqual([
      ['github.workflow.read', 'read'],
      ['github.workflow.run', 'create'],
      ['github.workflow.cancel', 'delete'],
      ['github.workflow.logs.read', 'read'],
    ]);
  });
});
