import { mockErrorHandler } from '@backstage/backend-test-utils';
import { NotAllowedError } from '@backstage/errors';
import { BasicPermission } from '@backstage/plugin-permission-common';
import express from 'express';
import request from 'supertest';
import { createRouter } from './router';
import { GithubWorkflowsServiceApi } from './services/types';
import { MockGithubWorkflowsService } from './services/MockGithubWorkflowsService';

function spyOnService(service: GithubWorkflowsServiceApi) {
  const methods = [
    'listWorkflows',
    'listBranchesFromRepo',
    'getBranchDefaultFromRepo',
    'startWorkflowRun',
    'stopWorkflowRun',
    'listJobsForWorkflowRun',
    'getWorkflowRunById',
    'downloadJobLogsForWorkflowRun',
    'getEnvironmentsList',
  ] as const;
  for (const m of methods) {
    jest.spyOn(service, m);
  }
  return service as jest.Mocked<GithubWorkflowsServiceApi>;
}

describe('createRouter', () => {
  let app: express.Express;
  let mockService: jest.Mocked<GithubWorkflowsServiceApi>;
  const authorize = jest.fn();

  beforeAll(async () => {
    mockService = spyOnService(new MockGithubWorkflowsService());

    const router = await createRouter({
      authorize,
      githubWorkflowsService: mockService,
    });

    app = express();
    app.use(router);
    app.use(mockErrorHandler());
  });

  beforeEach(() => {
    authorize.mockImplementation(async (_req, _permission, repository) => ({
      hostname: repository.hostname,
      githubRepoSlug: repository.githubRepoSlug,
    }));
  });

  afterEach(() => jest.clearAllMocks());

  const repository = { hostname: 'github.com', githubRepoSlug: 'org/repo' };
  const get = (path: string, query: object = {}) =>
    request(app)
      .get(path)
      .query({ ...repository, ...query });
  const post = (path: string, body: object) =>
    request(app)
      .post(path)
      .send({ ...repository, ...body });

  describe.each([
    {
      route: 'GET /workflows',
      permission: 'github.workflow.read',
      method: 'listWorkflows',
      call: () => get('/workflows', { branch: 'main' }),
    },
    {
      route: 'GET /branches',
      permission: 'github.workflow.read',
      method: 'listBranchesFromRepo',
      call: () => get('/branches'),
    },
    {
      route: 'GET /default-branch',
      permission: 'github.workflow.read',
      method: 'getBranchDefaultFromRepo',
      call: () => get('/default-branch'),
    },
    {
      route: 'GET /jobs',
      permission: 'github.workflow.read',
      method: 'listJobsForWorkflowRun',
      call: () => get('/jobs', { id: '5001' }),
    },
    {
      route: 'GET /workflow-run',
      permission: 'github.workflow.read',
      method: 'getWorkflowRunById',
      call: () => get('/workflow-run', { runId: '5001' }),
    },
    {
      route: 'GET /environments',
      permission: 'github.workflow.read',
      method: 'getEnvironmentsList',
      call: () => get('/environments'),
    },
    {
      route: 'GET /download-logs',
      permission: 'github.workflow.logs.read',
      method: 'downloadJobLogsForWorkflowRun',
      call: () => get('/download-logs', { jobId: '8001' }),
    },
    {
      route: 'POST /start-workflow',
      permission: 'github.workflow.run',
      method: 'startWorkflowRun',
      call: () => post('/start-workflow', { workflowId: 1001, branch: 'main' }),
    },
    {
      route: 'POST /stop-workflow',
      permission: 'github.workflow.cancel',
      method: 'stopWorkflowRun',
      call: () => post('/stop-workflow', { runId: 5001 }),
    },
  ] as const)('$route', ({ permission, method, call }) => {
    it(`requires ${permission} and uses the repository of the entity`, async () => {
      authorize.mockImplementation(async (_req, asked: BasicPermission) => {
        if (asked.name !== permission) throw new NotAllowedError(asked.name);
        return { hostname: 'ghe.example.com', githubRepoSlug: 'Org/Repo' };
      });

      expect((await call()).status).toBe(200);
      expect(mockService[method].mock.calls[0].slice(0, 2)).toEqual([
        'ghe.example.com',
        'Org/Repo',
      ]);
    });

    it('answers 403 and does not reach GitHub when refused', async () => {
      authorize.mockRejectedValue(new NotAllowedError('refused'));

      expect((await call()).status).toBe(403);
      expect(mockService[method]).not.toHaveBeenCalled();
    });
  });

  it('GET /workflows returns workflows', async () => {
    const res = await request(app)
      .get('/workflows')
      .query({ hostname: 'github.com', githubRepoSlug: 'org/repo', branch: 'main' });

    expect(res.status).toBe(200);
    expect(res.body).toHaveLength(3);
    expect(res.body[0].workflow.name).toBe('CI Build');
    expect(mockService.listWorkflows).toHaveBeenCalledWith('github.com', 'org/repo', 'main', undefined);
  });

  it('GET /workflows validates required params', async () => {
    const res = await request(app).get('/workflows').query({ hostname: 'github.com' });
    expect(res.status).toBe(400);
  });

  it('GET /branches returns branches', async () => {
    const res = await request(app)
      .get('/branches')
      .query({ hostname: 'github.com', githubRepoSlug: 'org/repo' });

    expect(res.status).toBe(200);
    expect(res.body).toHaveLength(3);
    expect(res.body[0].name).toBe('main');
  });

  it('GET /default-branch returns string', async () => {
    const res = await request(app)
      .get('/default-branch')
      .query({ hostname: 'github.com', githubRepoSlug: 'org/repo' });

    expect(res.status).toBe(200);
    expect(res.body).toBe('main');
  });

  it('POST /start-workflow dispatches workflow', async () => {
    const res = await request(app)
      .post('/start-workflow')
      .send({ hostname: 'github.com', githubRepoSlug: 'org/repo', workflowId: 1001, branch: 'main' });

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: 204 });
    expect(mockService.startWorkflowRun).toHaveBeenCalledWith('github.com', 'org/repo', 1001, 'main', undefined);
  });

  it('POST /stop-workflow cancels run', async () => {
    const res = await request(app)
      .post('/stop-workflow')
      .send({ hostname: 'github.com', githubRepoSlug: 'org/repo', runId: 5001 });

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: 202 });
  });

  it('GET /jobs returns jobs', async () => {
    const res = await request(app)
      .get('/jobs')
      .query({ hostname: 'github.com', githubRepoSlug: 'org/repo', id: '5001' });

    expect(res.status).toBe(200);
    expect(res.body.total_count).toBe(2);
    expect(res.body.jobs).toHaveLength(2);
  });

  it('GET /workflow-run returns workflow run', async () => {
    const res = await request(app)
      .get('/workflow-run')
      .query({ hostname: 'github.com', githubRepoSlug: 'org/repo', runId: '5001' });

    expect(res.status).toBe(200);
    expect(res.body.id).toBe(5001);
    expect(res.body.name).toBe('CI Build');
  });

  it('GET /download-logs returns log string', async () => {
    const res = await request(app)
      .get('/download-logs')
      .query({ hostname: 'github.com', githubRepoSlug: 'org/repo', jobId: '8001' });

    expect(res.status).toBe(200);
    expect(res.body).toContain('42 passed');
  });

  it('GET /environments returns environments', async () => {
    const res = await request(app)
      .get('/environments')
      .query({ hostname: 'github.com', githubRepoSlug: 'org/repo' });

    expect(res.status).toBe(200);
    expect(res.body.total_count).toBe(2);
    expect(res.body.environments[0].name).toBe('staging');
  });
});
