import { DiscoveryApi, FetchApi } from '@backstage/core-plugin-api';
import {
  CostPerAppError,
  fetchAppCost,
  fetchBillDays,
  fetchCostPerAppTable,
  isOpenMonth,
  lastClosedMonth,
  recentMonths,
} from './CostPerAppClient';

const BASE = 'http://localhost:7007/api/cost-insights-aws';
const APP_A = { namespace: 'default', kind: 'Component', name: 'app-a' };

const discoveryApi = {
  getBaseUrl: jest.fn().mockResolvedValue(BASE),
} as unknown as DiscoveryApi;

function fetchReturning(response: Record<string, unknown>) {
  return {
    fetch: jest.fn().mockResolvedValue(response),
  } as unknown as FetchApi & {
    fetch: jest.Mock;
  };
}

describe('CostPerAppClient requests', () => {
  it('asks the owner route for one entity and month', async () => {
    const fetchApi = fetchReturning({
      ok: true,
      json: async () => ({ app: 'app-a' }),
    });

    await fetchAppCost(discoveryApi, fetchApi, APP_A, '2026-11');

    expect(fetchApi.fetch).toHaveBeenCalledWith(
      `${BASE}/v1/cost-per-app/entity/default/Component/app-a?month=2026-11`,
    );
  });

  it('encodes each segment of the entity ref', async () => {
    const fetchApi = fetchReturning({
      ok: true,
      json: async () => ({ app: 'a/b' }),
    });

    await fetchAppCost(
      discoveryApi,
      fetchApi,
      { namespace: 'team a', kind: 'Component', name: 'a/b?c' },
      '2026-11',
    );

    expect(fetchApi.fetch).toHaveBeenCalledWith(
      `${BASE}/v1/cost-per-app/entity/team%20a/Component/a%2Fb%3Fc?month=2026-11`,
    );
  });

  it('keeps the HTTP status and the failing source of an error response', async () => {
    const fetchApi = fetchReturning({
      ok: false,
      status: 502,
      statusText: 'Bad Gateway',
      json: async () => ({
        error: 'cost source unavailable',
        source: 'aws-bill',
      }),
    });

    await expect(
      fetchAppCost(discoveryApi, fetchApi, APP_A, '2026-11'),
    ).rejects.toMatchObject({ status: 502, source: 'aws-bill' });
    await expect(
      fetchAppCost(discoveryApi, fetchApi, APP_A, '2026-11'),
    ).rejects.toBeInstanceOf(CostPerAppError);
  });

  it('reads the whole sentence of an error the Backstage error middleware sends as an object', async () => {
    const fetchApi = fetchReturning({
      ok: false,
      status: 500,
      statusText: 'Internal Server Error',
      json: async () => ({
        error: { name: 'Error', message: 'the cost table could not be read' },
        request: { method: 'GET', url: '/v1/cost-per-app/entity/x' },
        response: { statusCode: 500 },
      }),
    });

    await expect(
      fetchAppCost(discoveryApi, fetchApi, APP_A, '2026-11'),
    ).rejects.toMatchObject({
      status: 500,
      message: 'the cost table could not be read',
    });
  });

  it('asks the table route for one month', async () => {
    const table = { rows: [] };
    const fetchApi = fetchReturning({ ok: true, json: async () => table });

    await expect(
      fetchCostPerAppTable(discoveryApi, fetchApi, '2026-11'),
    ).resolves.toEqual(table);

    expect(fetchApi.fetch).toHaveBeenCalledWith(
      `${BASE}/v1/cost-per-app?month=2026-11`,
    );
  });

  it('asks the bill route for the days of a period', async () => {
    const days = [{ date: '2026-11-01', services: { RDS: 2 } }];
    const fetchApi = fetchReturning({ ok: true, json: async () => ({ days }) });

    await expect(
      fetchBillDays(discoveryApi, fetchApi, {
        from: '2026-11-01',
        to: '2026-12-01',
      }),
    ).resolves.toEqual(days);

    expect(fetchApi.fetch).toHaveBeenCalledWith(
      `${BASE}/v1/cost-per-app/bill?from=2026-11-01&to=2026-12-01`,
    );
  });
});

describe('month helpers', () => {
  it('treats the month before today as the last closed one', () => {
    expect(lastClosedMonth(new Date(2026, 11, 2))).toBe('2026-11');
    expect(lastClosedMonth(new Date(2027, 0, 15))).toBe('2026-12');
  });

  it('lists the current month first, then the previous ones', () => {
    expect(recentMonths(new Date(2026, 11, 2), 3)).toEqual([
      '2026-12',
      '2026-11',
      '2026-10',
    ]);
  });

  it('closes a month at midnight UTC, as the bill does', () => {
    const today = new Date('2026-12-01T01:00:00Z');

    expect(lastClosedMonth(today)).toBe('2026-11');
    expect(recentMonths(today, 1)).toEqual(['2026-12']);
    expect(isOpenMonth('2026-12', today)).toBe(true);
  });

  it('marks only the current month as open', () => {
    const today = new Date(2026, 11, 2);

    expect(isOpenMonth('2026-12', today)).toBe(true);
    expect(isOpenMonth('2026-11', today)).toBe(false);
  });
});
