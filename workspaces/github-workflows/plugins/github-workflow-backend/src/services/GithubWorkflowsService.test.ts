import { mockServices } from '@backstage/backend-test-utils';
import { GithubWorkflowsService } from './GithubWorkflowsService';

const listWorkflowRuns = jest.fn();

jest.mock('@octokit/rest', () => ({
  Octokit: jest.fn(() => ({
    actions: {
      listRepoWorkflows: async () => ({
        data: {
          workflows: [
            {
              id: 1,
              name: 'Deploy',
              state: 'active',
              html_url: 'https://github.com/example-org/shop/deploy.yml',
              path: '.github/workflows/deploy.yml',
            },
          ],
        },
      }),
      listWorkflowRuns,
    },
    repos: {
      getContent: async () => ({
        data: {
          content: Buffer.from('on: workflow_dispatch').toString('base64'),
        },
      }),
    },
  })),
}));

describe('GithubWorkflowsService', () => {
  const service = new GithubWorkflowsService(
    mockServices.rootConfig({
      data: {
        integrations: { github: [{ host: 'github.com', token: 'example' }] },
      },
    }),
    mockServices.logger.mock(),
  );
  const latestRun = async () =>
    (await service.listWorkflows('github.com', 'example-org/shop', 'main'))[0]
      .latestRun;

  it('answers no failure for a workflow that never ran', async () => {
    listWorkflowRuns.mockResolvedValue({ data: { workflow_runs: [] } });

    expect(await latestRun()).toEqual({
      status: 'completed',
      conclusion: 'default',
    });
  });

  it('answers the state of the last run', async () => {
    listWorkflowRuns.mockResolvedValue({
      data: {
        workflow_runs: [{ id: 77, status: 'completed', conclusion: 'failure' }],
      },
    });

    expect(await latestRun()).toEqual({
      id: 77,
      status: 'completed',
      conclusion: 'failure',
    });
  });
});
