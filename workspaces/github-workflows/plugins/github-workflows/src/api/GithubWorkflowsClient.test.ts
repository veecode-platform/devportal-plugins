import { GithubWorkflowsClient } from './GithubWorkflowsClient';

function clientAnswering(body: string, init: ResponseInit) {
  return new GithubWorkflowsClient({
    discoveryApi: { getBaseUrl: async () => 'http://backend.example.com' },
    fetchApi: { fetch: async () => new Response(body, init) },
  });
}

describe('GithubWorkflowsClient', () => {
  const refusal = JSON.stringify({
    error: {
      name: 'NotAllowedError',
      message: 'Not allowed: github.workflow.run',
    },
  });

  it('reports the message of the backend when a read is refused', async () => {
    const client = clientAnswering(refusal, { status: 403 });

    await expect(
      client.listBranchesFromRepo('github.com', 'example-org/shop'),
    ).rejects.toThrow('Not allowed: github.workflow.run');
  });

  it('reports the message of the backend when an action is refused', async () => {
    const client = clientAnswering(refusal, { status: 403 });

    await expect(
      client.startWorkflowRun('github.com', 'example-org/shop', 1, 'main'),
    ).rejects.toThrow('Not allowed: github.workflow.run');
  });

  it('reports the status when the answer has no message', async () => {
    const client = clientAnswering('<html></html>', {
      status: 502,
      statusText: 'Bad Gateway',
    });

    await expect(
      client.listBranchesFromRepo('github.com', 'example-org/shop'),
    ).rejects.toThrow('502 Bad Gateway');
  });
});
