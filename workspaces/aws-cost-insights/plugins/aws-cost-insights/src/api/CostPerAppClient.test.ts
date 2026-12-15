import { DiscoveryApi, FetchApi } from '@backstage/core-plugin-api';
import {
  CostPerAppError,
  CostPerAppRow,
  fetchAppCost,
  fetchCostPerAppTable,
  isOpenMonth,
  lastClosedMonth,
  recentMonths,
  sortRows,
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
  it('asks the owner route for one entity and month, encoding each segment', async () => {
    const fetchApi = fetchReturning({ ok: true, json: async () => ({}) });

    await fetchAppCost(discoveryApi, fetchApi, APP_A, '2026-11');
    await fetchAppCost(
      discoveryApi,
      fetchApi,
      { namespace: 'team a', kind: 'Component', name: 'a/b?c' },
      '2026-11',
    );

    expect(fetchApi.fetch.mock.calls.map(([url]) => url)).toEqual([
      `${BASE}/v1/cost-per-app/entity/default/Component/app-a?month=2026-11`,
      `${BASE}/v1/cost-per-app/entity/team%20a/Component/a%2Fb%3Fc?month=2026-11`,
    ]);
  });

  it('keeps the HTTP status and the failing source of an error response', async () => {
    const fetchApi = fetchReturning({
      ok: false,
      status: 502,
      statusText: 'Bad Gateway',
      json: async () => ({ error: 'indisponível', source: 'aws-bill' }),
    });

    const failure = fetchAppCost(discoveryApi, fetchApi, APP_A, '2026-11');

    await expect(failure).rejects.toBeInstanceOf(CostPerAppError);
    await expect(failure).rejects.toMatchObject({
      status: 502,
      source: 'aws-bill',
    });
  });

  it('sends the chosen sort with the table request', async () => {
    const fetchApi = fetchReturning({ ok: true, json: async () => ({}) });

    await fetchCostPerAppTable(
      discoveryApi,
      fetchApi,
      '2026-11',
      'databaseAndFiles',
    );

    expect(fetchApi.fetch).toHaveBeenCalledWith(
      `${BASE}/v1/cost-per-app?month=2026-11&sort=databaseAndFiles`,
    );
  });
});

describe('sortRows', () => {
  const row = (
    app: string,
    total: number | null,
    databaseAndFiles: number | null,
  ) =>
    ({
      app,
      amounts: {},
      total,
      databaseAndFiles,
      database: null,
    } as CostPerAppRow);

  it('orders by the chosen metric, puts unmeasured totals last, and breaks ties by name', () => {
    const rows = [
      row('b', 10, 1),
      row('a', null, 9),
      row('c', 10, 2),
      row('d', 30, 0),
    ];

    expect(sortRows(rows, 'total').map(r => r.app)).toEqual([
      'd',
      'b',
      'c',
      'a',
    ]);
    expect(sortRows(rows, 'databaseAndFiles').map(r => r.app)).toEqual([
      'a',
      'c',
      'b',
      'd',
    ]);
  });
});

describe('month helpers', () => {
  it('lists the open month first and treats the month before today as the last closed one', () => {
    const today = new Date(2026, 11, 2);

    expect(lastClosedMonth(today)).toBe('2026-11');
    expect(recentMonths(today, 3)).toEqual(['2026-12', '2026-11', '2026-10']);
    expect(isOpenMonth('2026-12', today)).toBe(true);
    expect(isOpenMonth('2026-11', today)).toBe(false);
  });

  it('closes a month at midnight UTC, as the bill does', () => {
    const today = new Date('2026-12-01T01:00:00Z');

    expect(lastClosedMonth(today)).toBe('2026-11');
    expect(recentMonths(today, 1)).toEqual(['2026-12']);
    expect(isOpenMonth('2026-12', today)).toBe(true);
  });
});
