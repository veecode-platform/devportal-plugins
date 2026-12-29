import { DiscoveryApi, FetchApi } from '@backstage/core-plugin-api';
import {
  ClusterCostError,
  fetchEntityClusterCost,
  fetchYesterdayClusterSpend,
  isClusterCostForbidden,
  isClusterCostOff,
} from './OpenCostClient';

const BASE = 'http://localhost:7007/api/cost-insights-aws';

function clients(reply: {
  ok: boolean;
  status: number;
  body?: unknown;
  bodyFails?: boolean;
}) {
  const fetch = jest.fn(async () => ({
    ok: reply.ok,
    status: reply.status,
    statusText: 'status',
    json: reply.bodyFails
      ? jest.fn().mockRejectedValue(new SyntaxError('not JSON'))
      : jest.fn().mockResolvedValue(reply.body),
  }));
  const discoveryApi = {
    getBaseUrl: jest.fn().mockResolvedValue(BASE),
  } as unknown as DiscoveryApi;
  return { discoveryApi, fetchApi: { fetch } as unknown as FetchApi, fetch };
}

describe('fetchYesterdayClusterSpend', () => {
  it('reads the backend route, with no query string the browser chose', async () => {
    const body = { window: 'yesterday', spend: 10, efficiency: 0.375 };
    const { discoveryApi, fetchApi, fetch } = clients({
      ok: true,
      status: 200,
      body,
    });

    await expect(
      fetchYesterdayClusterSpend(discoveryApi, fetchApi),
    ).resolves.toEqual(body);
    expect(fetch).toHaveBeenCalledWith(`${BASE}/v1/cluster-cost/yesterday`);
  });

  it('keeps the status and the not-configured code of a failed read', async () => {
    const { discoveryApi, fetchApi } = clients({
      ok: false,
      status: 503,
      body: {
        error: 'cluster cost is not configured on this portal',
        code: 'opencost-not-configured',
      },
    });

    const error = await fetchYesterdayClusterSpend(
      discoveryApi,
      fetchApi,
    ).catch(e => e);

    expect(error).toBeInstanceOf(ClusterCostError);
    expect(error.status).toBe(503);
    expect(isClusterCostOff(error)).toBe(true);
    expect(isClusterCostForbidden(error)).toBe(false);
  });

  it('still reports the status when the failed answer is not JSON', async () => {
    const { discoveryApi, fetchApi } = clients({
      ok: false,
      status: 502,
      bodyFails: true,
    });

    const error = await fetchYesterdayClusterSpend(
      discoveryApi,
      fetchApi,
    ).catch(e => e);

    expect(error.status).toBe(502);
    expect(error.message).toBe('status');
    expect(isClusterCostOff(error)).toBe(false);
    expect(isClusterCostForbidden(error)).toBe(false);
  });

  it('reads the whole sentence of an error the Backstage error middleware sends as an object', async () => {
    const { discoveryApi, fetchApi } = clients({
      ok: false,
      status: 500,
      body: {
        error: { name: 'Error', message: 'the cluster cost could not be read' },
        request: { method: 'GET', url: '/v1/cluster-cost/yesterday' },
        response: { statusCode: 500 },
      },
    });

    const error = await fetchYesterdayClusterSpend(
      discoveryApi,
      fetchApi,
    ).catch(e => e);

    expect(error.message).toBe('the cluster cost could not be read');
  });

  it('falls back to the status text for the middleware answer to a refused read, which has no message', async () => {
    const { discoveryApi, fetchApi } = clients({
      ok: false,
      status: 403,
      body: {
        error: { name: 'NotAllowedError', message: '' },
        request: { method: 'GET', url: '/v1/cluster-cost/yesterday' },
        response: { statusCode: 403 },
      },
    });

    const error = await fetchYesterdayClusterSpend(
      discoveryApi,
      fetchApi,
    ).catch(e => e);

    expect(error.message).toBe('status');
    expect(isClusterCostForbidden(error)).toBe(true);
  });
});

describe('fetchEntityClusterCost', () => {
  it('sends only the entity reference, each part encoded', async () => {
    const body = {
      window: '7d',
      allocation: {
        name: 'app a/b',
        cpuCost: 1,
        ramCost: 1,
        totalCost: 2,
        efficiency: null,
      },
    };
    const { discoveryApi, fetchApi, fetch } = clients({
      ok: true,
      status: 200,
      body,
    });

    await expect(
      fetchEntityClusterCost(discoveryApi, fetchApi, {
        namespace: 'default',
        kind: 'Component',
        name: 'app a/b',
      }),
    ).resolves.toEqual(body);
    expect(fetch).toHaveBeenCalledWith(
      `${BASE}/v1/cluster-cost/entity/default/Component/app%20a%2Fb`,
    );
  });

  it('reports a forbidden read as the permission the card asks for', async () => {
    const { discoveryApi, fetchApi } = clients({
      ok: false,
      status: 403,
      body: { error: 'the cost read permission is needed' },
    });

    const error = await fetchEntityClusterCost(discoveryApi, fetchApi, {
      namespace: 'default',
      kind: 'component',
      name: 'app-a',
    }).catch(e => e);

    expect(isClusterCostForbidden(error)).toBe(true);
    expect(isClusterCostOff(error)).toBe(false);
  });

  it('does not treat an ordinary error as off or forbidden', () => {
    expect(isClusterCostOff(new Error('boom'))).toBe(false);
    expect(isClusterCostForbidden(new Error('boom'))).toBe(false);
  });
});
