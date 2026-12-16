/**
 * Copyright Amazon.com, Inc. or its affiliates. All Rights Reserved.
 * Licensed under the Apache License, Version 2.0 (the "License").
 * You may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *     http://www.apache.org/licenses/LICENSE-2.0
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

import { CostExplorerClient } from '@aws-sdk/client-cost-explorer';
import { CostInsightsAwsConfigCostPerApp } from '../config/types';
import { toMicros } from './allocate';
import {
  appFromDatabase,
  appFromNamespace,
  CostPerAppDeps,
  createCostPerAppSource,
  databaseSizeQuery,
  hoursMeasured,
  JsonGetter,
  monthWindow,
  openCostTotals,
  thanosInstant,
  thanosRange,
  volumeBytesQuery,
} from './sources';
import { databaseLoadQuery } from './databaseLoad';
import { CostSourceError } from './router';

const MONTH = '2026-11';
const monthSpan = monthWindow(MONTH);
const HOUR = 3600;

const config: CostInsightsAwsConfigCostPerApp = {
  opencostBaseUrl: 'http://opencost.example',
  opencostLabelKey: 'app.kubernetes.io/part-of',
  platformNamespaces: ['kong', 'observability', 'kube-system'],
  thanosBaseUrl: 'http://thanos.example',
  environments: ['dev'],
  volumeStorageClass: 'efs-apps',
  databaseVcpus: 2,
  databaseIdle: 'platform',
  databaseMetricSelector: '',
  sharedServices: ['Amazon Elastic Load Balancing'],
  linkedAccountId: undefined,
};

function billGroup(service: string, usageType: string, amount: string) {
  return {
    Keys: [service, usageType],
    Metrics: { UnblendedCost: { Amount: amount } },
  };
}

const bill = {
  ResultsByTime: [
    {
      Groups: [
        billGroup(
          'Amazon Relational Database Service',
          'InstanceUsage:db',
          '20',
        ),
        billGroup('Amazon Relational Database Service', 'RDS:GP3-Storage', '4'),
        billGroup('Amazon Elastic File System', 'EFS:Storage', '2'),
        billGroup('Amazon Elastic Load Balancing', 'LoadBalancerUsage', '6'),
        billGroup('Amazon EC2', 'BoxUsage', '68'),
      ],
    },
  ],
};

/** Average active sessions per database: app-a 0.5 and app-b 1.5 on a two-vCPU server, postgres idle. */
const ACTIVE_SESSIONS: Record<string, number> = {
  'app-a_dev': 0.5,
  'app-b_dev': 1.5,
  postgres: 0,
};

/**
 * The range answer: one point per step from start to end, per database. The
 * value callback decides each point; returning undefined leaves that point out.
 */
function rangeAnswer(
  params: URLSearchParams,
  valueAt: (
    datname: string,
    timestamp: number,
  ) => string | undefined = datname => String(ACTIVE_SESSIONS[datname]),
) {
  const start = Number(params.get('start'));
  const end = Number(params.get('end'));
  const step = Number(params.get('step'));
  const result = Object.keys(ACTIVE_SESSIONS).map(datname => {
    const values: Array<[number, string]> = [];
    for (let timestamp = start; timestamp <= end; timestamp += step) {
      const value = valueAt(datname, timestamp);
      if (value !== undefined) {
        values.push([timestamp, value]);
      }
    }
    return { metric: { datname }, values };
  });
  return { status: 'success', data: { resultType: 'matrix', result } };
}

/** Fake HTTP and Cost Explorer that answer the same month as the fixture. */
function fakeGetter(
  range: (params: URLSearchParams) => unknown = params => rangeAnswer(params),
): JsonGetter {
  return async url => {
    const parsed = new URL(url);
    if (parsed.pathname.endsWith('/allocation/compute')) {
      const aggregate = parsed.searchParams.get('aggregate');
      if (aggregate === 'namespace') {
        return { data: [{ kong: { totalCost: 8 } }] };
      }
      // A platform workload with the app label belongs to platform services.
      if (parsed.searchParams.get('shareIdle') === 'true') {
        return {
          data: [
            {
              'app-a-dev/app-a': { totalCost: 14 },
              'app-b-dev/app-b': { totalCost: 42 },
              'observability/thanos': { totalCost: 7 },
            },
          ],
        };
      }
      return {
        data: [
          {
            'app-a-dev/app-a': { totalCost: 10 },
            'app-b-dev/app-b': { totalCost: 30 },
            'observability/thanos': { totalCost: 5 },
            'app-a-dev/__unallocated__': { totalCost: 1 },
            __idle__: { totalCost: 3 },
          },
        ],
      };
    }

    if (parsed.pathname.endsWith('/api/v1/query_range')) {
      return range(parsed.searchParams);
    }

    const query = parsed.searchParams.get('query') ?? '';
    const sample = (datname: string, value: string) => ({
      metric: { datname },
      value: [0, value],
    });
    if (query.includes('pg_database_size_bytes')) {
      return {
        status: 'success',
        data: {
          result: [
            sample('app-a_dev', '1'),
            sample('app-b_dev', '1'),
            sample('postgres', '9'),
          ],
        },
      };
    }
    return {
      status: 'success',
      data: {
        result: [
          { metric: { namespace: 'app-a-dev' }, value: [0, '1'] },
          { metric: { namespace: 'app-b-dev' }, value: [0, '3'] },
          { metric: { namespace: 'apps-dev' }, value: [0, '99'] },
        ],
      },
    };
  };
}

function depsWith(
  send: jest.Mock,
  overrides: Partial<CostInsightsAwsConfigCostPerApp> = {},
): CostPerAppDeps {
  return {
    config: { ...config, ...overrides },
    costMetric: 'UnblendedCost',
    costExplorer: { send } as unknown as Pick<CostExplorerClient, 'send'>,
  };
}

describe('monthWindow', () => {
  it('covers the calendar month, from its first day up to the next month', () => {
    expect(monthSpan).toMatchObject({
      start: '2026-11-01',
      end: '2026-12-01',
      days: 30,
      startEpochSeconds: Date.UTC(2026, 10, 1) / 1000,
      endEpochSeconds: Date.UTC(2026, 11, 1) / 1000,
    });
    expect(monthWindow('2026-02').days).toBe(28);
  });
});

describe('hoursMeasured', () => {
  it('counts every hour of a month that has ended', () => {
    expect(hoursMeasured(monthSpan, Date.UTC(2027, 0, 1))).toBe(30 * 24);
  });

  it('counts only the hours that have passed in a month still in progress', () => {
    const december = monthWindow('2026-12');

    expect(hoursMeasured(december, Date.UTC(2026, 11, 2, 5, 30))).toBe(29);
    expect(hoursMeasured(december, Date.UTC(2026, 10, 30))).toBe(0);
  });
});

describe('app names from measured resources', () => {
  it('reads the app from a database name ending in the environment', () => {
    expect(appFromDatabase('app-c_dev', ['dev'])).toBe('app-c');
  });

  it('ignores system databases and other environments', () => {
    expect(appFromDatabase('postgres', ['dev'])).toBeUndefined();
    expect(appFromDatabase('app-c_prod', ['dev'])).toBeUndefined();
  });

  it('reads the app from a namespace, and never reads the shared apps namespace as an app', () => {
    expect(appFromNamespace('app-d-dev', ['dev'])).toBe('app-d');
    expect(appFromNamespace('apps-dev', ['dev'])).toBeUndefined();
    expect(appFromNamespace('kube-system', ['dev'])).toBeUndefined();
  });
});

describe('openCostTotals', () => {
  it.each([true, false])(
    'asks OpenCost for one aggregated month with shareIdle=%s',
    async shareIdle => {
      const seen: string[] = [];
      const getter: JsonGetter = async url => {
        seen.push(url);
        return { data: [{ 'app-a': { totalCost: 10 } }] };
      };

      const totals = await openCostTotals(
        getter,
        'http://opencost.example',
        monthSpan,
        'label:app.kubernetes.io/part-of',
        shareIdle,
      );

      expect(totals).toEqual({ 'app-a': 10 });
      const query = new URL(seen[0]).searchParams;
      expect(query.get('window')).toBe(
        '2026-11-01T00:00:00Z,2026-12-01T00:00:00Z',
      );
      expect(query.get('aggregate')).toBe('label:app.kubernetes.io/part-of');
      expect(query.get('accumulate')).toBe('true');
      expect(query.get('shareIdle')).toBe(String(shareIdle));
      expect(query.get('includeIdle')).toBe(shareIdle ? 'true' : null);
    },
  );
});

describe('thanosInstant', () => {
  it('turns each series into its labels and a number', async () => {
    const getter: JsonGetter = async () => ({
      status: 'success',
      data: {
        result: [{ metric: { datname: 'app-c_dev' }, value: [0, '1.5'] }],
      },
    });

    const samples = await thanosInstant(
      getter,
      'http://thanos.example',
      'up',
      1,
    );

    expect(samples).toEqual([{ labels: { datname: 'app-c_dev' }, value: 1.5 }]);
  });

  it('reports a failed query as a Thanos source error', async () => {
    const getter: JsonGetter = async () => ({ status: 'error' });

    await expect(
      thanosInstant(getter, 'http://thanos.example', 'up', 1),
    ).rejects.toMatchObject({ source: 'thanos' });
    await expect(
      thanosRange(getter, 'http://thanos.example', 'up', 0, 3600, 3600),
    ).rejects.toMatchObject({ source: 'thanos' });
  });
});

describe('thanosRange', () => {
  it('turns each series into its labels and its points, in order', async () => {
    const getter: JsonGetter = async () => ({
      status: 'success',
      data: {
        resultType: 'matrix',
        result: [
          {
            metric: { datname: 'app-c_dev' },
            values: [
              [0, '1.5'],
              [3600, '2'],
            ],
          },
        ],
      },
    });

    const series = await thanosRange(
      getter,
      'http://thanos.example',
      'up',
      0,
      3600,
      3600,
    );

    expect(series).toEqual([
      {
        labels: { datname: 'app-c_dev' },
        points: [
          [0, 1.5],
          [3600, 2],
        ],
      },
    ]);
  });
});

describe('createCostPerAppSource', () => {
  it('builds the month from the measured sources, and not assigned makes the bill add up', async () => {
    const send = jest.fn().mockResolvedValue(bill);
    const source = createCostPerAppSource(depsWith(send), fakeGetter());

    const report = await source.getReport(MONTH);

    expect(report.bill).toBe(toMicros(100));
    const appA = report.rows.find(row => row.app === 'app-a');
    const appB = report.rows.find(row => row.app === 'app-b');
    expect(appA?.total).toBe(toMicros(25));
    expect(appB?.total).toBe(toMicros(71));
    expect(report.unassigned.total).toBe(toMicros(4));
    expect(report.unassigned.databaseAndFiles).toBe(toMicros(0));
    expect(report.rows.map(row => row.app)).toEqual(['app-a', 'app-b']);
  });

  it('reads every page of the bill', async () => {
    const [firstGroups, rest] = [
      bill.ResultsByTime[0].Groups.slice(0, 2),
      bill.ResultsByTime[0].Groups.slice(2),
    ];
    const send = jest
      .fn()
      .mockResolvedValueOnce({
        ResultsByTime: [{ Groups: firstGroups }],
        NextPageToken: 'page-2',
      })
      .mockResolvedValueOnce({ ResultsByTime: [{ Groups: rest }] });

    const report = await createCostPerAppSource(
      depsWith(send),
      fakeGetter(),
    ).getReport(MONTH);

    expect(report.bill).toBe(toMicros(100));
    expect(send.mock.calls[1][0].input.NextPageToken).toBe('page-2');
  });

  it('reads the bill in dollars when the configured metric counts usage', async () => {
    const send = jest.fn().mockResolvedValue(bill);

    const report = await createCostPerAppSource(
      { ...depsWith(send), costMetric: 'NormalizedUsageAmount' },
      fakeGetter(),
    ).getReport(MONTH);

    expect(send.mock.calls[0][0].input.Metrics).toEqual(['UnblendedCost']);
    expect(report.bill).toBe(toMicros(100));
  });

  it('splits stored data by size and time held, and shows the size averaged over the month', async () => {
    const send = jest.fn().mockResolvedValue(bill);
    const hours = monthSpan.days * 24;
    const getter: JsonGetter = async (url, source) => {
      const query = new URL(url).searchParams.get('query') ?? '';
      if (query.includes('pg_database_size_bytes')) {
        // app-a holds 1 GB on each of two servers all month; app-b holds 2 GB
        // for the month's last day.
        const byteHours = (gb: number, held: number) => String(gb * 1e9 * held);
        return {
          status: 'success',
          data: {
            result: [
              {
                metric: { datname: 'app-a_dev' },
                value: [0, byteHours(1, hours)],
              },
              {
                metric: { datname: 'app-a_dev' },
                value: [0, byteHours(1, hours)],
              },
              {
                metric: { datname: 'app-b_dev' },
                value: [0, byteHours(2, 24)],
              },
            ],
          },
        };
      }
      return fakeGetter()(url, source);
    };

    const report = await createCostPerAppSource(
      depsWith(send),
      getter,
    ).getReport(MONTH);

    const detail = (app: string) =>
      report.rows.find(row => row.app === app)?.database;
    expect(detail('app-a')?.sizeBytes).toBe(2e9);
    expect(detail('app-b')?.sizeBytes).toBeCloseTo((2e9 * 24) / hours);
    expect(detail('app-a')?.data).toBe(toMicros((4 * hours) / (hours + 24)));
  });

  it('asks Thanos for one point per hour, starting an hour after the month starts and ending at its end', async () => {
    const seen: URLSearchParams[] = [];
    const send = jest.fn().mockResolvedValue(bill);
    const getter = fakeGetter(params => {
      seen.push(params);
      return rangeAnswer(params);
    });

    await createCostPerAppSource(depsWith(send), getter).getReport(MONTH);

    expect(seen).toHaveLength(1);
    expect(Number(seen[0].get('start'))).toBe(
      monthSpan.startEpochSeconds + HOUR,
    );
    expect(Number(seen[0].get('end'))).toBe(monthSpan.endEpochSeconds);
    expect(seen[0].get('step')).toBe(String(HOUR));
  });

  it('measures a month still in progress up to the current hour', async () => {
    const seen: URLSearchParams[] = [];
    const send = jest.fn().mockResolvedValue(bill);
    const getter = fakeGetter(params => {
      seen.push(params);
      return rangeAnswer(params);
    });
    const deps: CostPerAppDeps = {
      ...depsWith(send),
      now: () => Date.UTC(2026, 11, 2),
    };

    const report = await createCostPerAppSource(deps, getter).getReport(
      '2026-12',
    );

    const december = monthWindow('2026-12');
    expect(Number(seen[0].get('end'))).toBe(
      december.startEpochSeconds + 24 * HOUR,
    );
    expect(report.databaseServer).not.toBeNull();
  });

  it('measures sizes over the hours that have passed, one point per hour', async () => {
    const send = jest.fn().mockResolvedValue(bill);
    const sizeAsks: URLSearchParams[] = [];
    const answer = fakeGetter();
    const getter: JsonGetter = async (url, source) => {
      const params = new URL(url).searchParams;
      if (params.get('query')?.includes('pg_database_size_bytes')) {
        sizeAsks.push(params);
      }
      return answer(url, source);
    };
    const december = monthWindow('2026-12');

    await createCostPerAppSource(
      { ...depsWith(send), now: () => Date.UTC(2026, 11, 1, 1, 1) },
      getter,
    ).getReport('2026-12');

    expect(Number(sizeAsks[0].get('time'))).toBe(
      december.startEpochSeconds + HOUR,
    );
    expect(sizeAsks[0].get('query')).toBe(
      databaseSizeQuery(['dev'], '', `${HOUR - 1}s`),
    );
  });

  it('keeps an app whose name is also an object property', async () => {
    const send = jest.fn().mockResolvedValue(bill);
    const getter: JsonGetter = async (url, source) => {
      const parsed = new URL(url);
      if (
        parsed.pathname.endsWith('/allocation/compute') &&
        parsed.searchParams.get('aggregate') !== 'namespace'
      ) {
        return { data: [{ 'constructor-dev/constructor': { totalCost: 20 } }] };
      }
      return fakeGetter()(url, source);
    };

    const report = await createCostPerAppSource(
      depsWith(send),
      getter,
    ).getReport(MONTH);

    expect(
      report.rows.find(row => row.app === 'constructor')?.amounts.clusterDirect,
    ).toEqual({ status: 'ok', amount: toMicros(20) });
  });

  it('keeps the database line unavailable when fewer than 90% of the hours have load samples', async () => {
    const send = jest.fn().mockResolvedValue(bill);
    const getter = fakeGetter(params =>
      rangeAnswer(params, (_datname, timestamp) =>
        (timestamp - monthSpan.startEpochSeconds) / HOUR <= 600
          ? '1800'
          : undefined,
      ),
    );

    const report = await createCostPerAppSource(
      depsWith(send),
      getter,
    ).getReport(MONTH);

    expect(report.rows.every(row => row.database === null)).toBe(true);
    expect(
      report.rows.every(row => row.amounts.database.status === 'unavailable'),
    ).toBe(true);
    expect(report.databaseServer).toBeNull();
    expect(report.unassigned.total).toBeNull();
  });

  it('fills an hour whose sample is not a number with the measured share, so an app keeps its amount', async () => {
    const send = jest.fn().mockResolvedValue(bill);
    const getter = fakeGetter(params =>
      rangeAnswer(params, (datname, timestamp) =>
        timestamp === monthSpan.startEpochSeconds + HOUR
          ? 'NaN'
          : String(ACTIVE_SESSIONS[datname]),
      ),
    );

    const report = await createCostPerAppSource(
      depsWith(send),
      getter,
    ).getReport(MONTH);

    const appA = report.rows.find(row => row.app === 'app-a');
    expect(appA?.amounts.database).toEqual({
      status: 'ok',
      amount: toMicros(7),
    });
    expect(report.databaseServer).not.toBeNull();
  });

  it('adds the configured server selector to the load query and the size query, so only that server is measured', async () => {
    const send = jest.fn().mockResolvedValue(bill);
    const selector = 'job="postgres-exporter-example"';
    const queries: string[] = [];
    const answer = fakeGetter();
    const getter: JsonGetter = async (url, source) => {
      const query = new URL(url).searchParams.get('query');
      if (query !== null) {
        queries.push(query);
      }
      return answer(url, source);
    };

    await createCostPerAppSource(
      depsWith(send, { databaseMetricSelector: selector }),
      getter,
    ).getReport(MONTH);

    const loadQueries = queries.filter(query =>
      query.includes('pg_stat_activity_count'),
    );
    const sizeQueries = queries.filter(query =>
      query.includes('pg_database_size_bytes'),
    );
    expect(loadQueries.length).toBeGreaterThan(0);
    expect(sizeQueries.length).toBeGreaterThan(0);
    for (const query of [...loadQueries, ...sizeQueries]) {
      expect(query).toContain(selector);
    }
  });

  it('keeps the rest of the report when no vCPU count is configured, leaving only the database line unavailable', async () => {
    const send = jest.fn().mockResolvedValue(bill);
    const source = createCostPerAppSource(
      depsWith(send, { databaseVcpus: undefined }),
      fakeGetter(),
    );

    const report = await source.getReport(MONTH);

    expect(
      report.rows.every(row => row.amounts.database.status === 'unavailable'),
    ).toBe(true);
    expect(report.databaseServer).toBeNull();
    expect(report.unassigned.amounts.sharedAws).toEqual({
      status: 'ok',
      amount: toMicros(0),
    });
  });

  it('marks the database unavailable when the month has no database measurement', async () => {
    const send = jest.fn().mockResolvedValue(bill);
    const getter: JsonGetter = async (url, source) => {
      const parsed = new URL(url);
      if (
        parsed.searchParams.get('query')?.includes('pg_database_size_bytes')
      ) {
        return { status: 'success', data: { result: [] } };
      }
      return fakeGetter()(url, source);
    };

    const report = await createCostPerAppSource(
      depsWith(send),
      getter,
    ).getReport(MONTH);

    expect(
      report.rows.every(row => row.amounts.database.status === 'unavailable'),
    ).toBe(true);
    expect(report.unassigned.total).toBeNull();
  });

  it('keeps a volume that only the shared apps namespace holds in not assigned, with the files line measured', async () => {
    const send = jest.fn().mockResolvedValue(bill);
    const getter: JsonGetter = async (url, source) => {
      const query = new URL(url).searchParams.get('query') ?? '';
      if (query.includes('kubelet_volume_stats')) {
        return {
          status: 'success',
          data: {
            result: [{ metric: { namespace: 'apps-dev' }, value: [0, '99'] }],
          },
        };
      }
      return fakeGetter()(url, source);
    };

    const report = await createCostPerAppSource(
      depsWith(send),
      getter,
    ).getReport(MONTH);

    expect(report.unassigned.amounts.files).toEqual({
      status: 'ok',
      amount: toMicros(2),
    });
    expect(report.rows.every(row => row.amounts.files.status === 'ok')).toBe(
      true,
    );
  });

  it.each([
    [
      '222222222222',
      { Dimensions: { Key: 'LINKED_ACCOUNT', Values: ['222222222222'] } },
    ],
    [undefined, undefined],
  ])(
    'filters the bill by linked account %s',
    async (linkedAccountId, filter) => {
      const send = jest.fn().mockResolvedValue(bill);

      await createCostPerAppSource(
        depsWith(send, { linkedAccountId }),
        fakeGetter(),
      ).getReport(MONTH);

      expect(send.mock.calls[0][0].input.Filter).toEqual(filter);
    },
  );

  it('asks Thanos for the database load and the volume bytes with the queries below', async () => {
    const send = jest.fn().mockResolvedValue(bill);
    const queries: string[] = [];
    const answer = fakeGetter();
    const getter: JsonGetter = async (url, source) => {
      const query = new URL(url).searchParams.get('query');
      if (query !== null) {
        queries.push(query);
      }
      return answer(url, source);
    };

    await createCostPerAppSource(depsWith(send), getter).getReport(MONTH);

    expect(queries).toContain(databaseLoadQuery(''));
    expect(queries).toContain(
      databaseSizeQuery(['dev'], '', `${30 * 24 * HOUR - 1}s`),
    );
    expect(queries).toContain(
      volumeBytesQuery('efs-apps', `${30 * 24 * HOUR - 1}s`),
    );
  });

  it('answers with the source that failed when the bill cannot be read', async () => {
    const send = jest.fn().mockRejectedValue(new Error('throttled'));
    const source = createCostPerAppSource(depsWith(send), fakeGetter());

    await expect(source.getReport(MONTH)).rejects.toBeInstanceOf(
      CostSourceError,
    );
  });

  it('answers with Thanos as the source when the database load cannot be read', async () => {
    const send = jest.fn().mockResolvedValue(bill);
    const source = createCostPerAppSource(
      depsWith(send),
      fakeGetter(() => ({ status: 'error' })),
    );

    const failure = source.getReport(MONTH);
    await expect(failure).rejects.toBeInstanceOf(CostSourceError);
    await expect(failure).rejects.toMatchObject({ source: 'thanos' });
  });

  it('refuses to build the month without the OpenCost address', async () => {
    const send = jest.fn().mockResolvedValue(bill);
    const source = createCostPerAppSource(
      depsWith(send, { opencostBaseUrl: undefined }),
      fakeGetter(),
    );

    await expect(source.getReport(MONTH)).rejects.toMatchObject({
      source: 'opencost',
    });
  });
});

describe('databaseLoadQuery', () => {
  it.each([
    [
      '',
      'avg_over_time((sum by (datname) (pg_stat_activity_count{state="active"}))[1h:1m])',
    ],
    [
      'job="postgres-exporter-example"',
      'avg_over_time((sum by (datname) (pg_stat_activity_count{state="active", job="postgres-exporter-example"}))[1h:1m])',
    ],
  ])(
    'sums the sessions of a database before averaging the hour (selector %j)',
    (selector, expected) => {
      expect(databaseLoadQuery(selector)).toBe(expected);
    },
  );
});

describe('volumeBytesQuery', () => {
  it('reduces each claim to one series on both sides before the join, then counts the shared folder of a namespace once', () => {
    expect(volumeBytesQuery('efs-apps', '2591999s')).toBe(
      'sum_over_time((max by (namespace) (max by (namespace, persistentvolumeclaim) (kubelet_volume_stats_used_bytes) * on (namespace, persistentvolumeclaim) group_left() max by (namespace, persistentvolumeclaim) (kube_persistentvolumeclaim_info{storageclass="efs-apps"})))[2591999s:1h])',
    );
  });
});

describe('databaseSizeQuery', () => {
  it('adds up each series hour by hour, each hour averaging its own samples, so a database held for a day weighs a day', () => {
    expect(databaseSizeQuery(['dev'], 'job="pg"', '2591999s')).toBe(
      'sum_over_time(avg_over_time(pg_database_size_bytes{datname=~"^[a-z][a-z0-9-]{1,32}[a-z0-9]_(dev)$", job="pg"}[1h])[2591999s:1h])',
    );
  });
});
