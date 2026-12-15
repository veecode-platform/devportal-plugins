import type { DiscoveryApi, FetchApi } from '@backstage/core-plugin-api';
import {
  collectionReport,
  valueOverview,
} from '../components/ValueTab/fixtures';
import { errorResponse } from '../components/ValueTab/testHelpers';
import { PlatformValueClient } from './PlatformValueClient';

const BASE_URL = 'http://localhost:7007/api/platform-value';

function jsonResponse(status: number, body: unknown): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
    text: async () => JSON.stringify(body),
  } as unknown as Response;
}

function textResponse(status: number, text: string): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    text: async () => text,
  } as unknown as Response;
}

function createClient(response: Response) {
  const fetch = jest.fn().mockResolvedValue(response);
  const discoveryApi: DiscoveryApi = {
    getBaseUrl: jest.fn().mockResolvedValue(BASE_URL),
  };
  const fetchApi = { fetch } as unknown as FetchApi;
  return {
    fetch,
    client: new PlatformValueClient({ discoveryApi, fetchApi }),
  };
}

describe('PlatformValueClient', () => {
  it('reads the overview of the requested days from the discovered base URL', async () => {
    const overview = valueOverview();
    const { fetch, client } = createClient(jsonResponse(200, overview));

    await expect(client.getOverview(28)).resolves.toEqual(overview);
    expect(fetch).toHaveBeenCalledWith(
      `${BASE_URL}/overview?days=28`,
      undefined,
    );
  });

  it('reads the collection report from its own route', async () => {
    const collection = collectionReport();
    const { fetch, client } = createClient(jsonResponse(200, collection));

    await expect(client.getCollection()).resolves.toEqual(collection);
    expect(fetch).toHaveBeenCalledWith(`${BASE_URL}/collection`, undefined);
  });

  it('fails with the status and the server message when the backend answers without success', async () => {
    const { client } = createClient(
      errorResponse(503, 'Service Unavailable', 'store is unavailable'),
    );

    await expect(client.getOverview(90)).rejects.toMatchObject({
      statusCode: 503,
      cause: expect.objectContaining({ message: 'store is unavailable' }),
    });
  });

  it('posts a collection and resolves when the backend accepts it', async () => {
    const { fetch, client } = createClient(textResponse(202, ''));

    await expect(client.collectNow()).resolves.toBeUndefined();
    expect(fetch).toHaveBeenCalledWith(`${BASE_URL}/collect`, {
      method: 'POST',
    });
  });
});
