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
  CostPerAppDeps,
  createCostPerAppSource,
  JsonGetter,
  monthWindow,
} from './sources';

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

  it('reads the bill in dollars when the configured metric counts usage, for the linked account only', async () => {
    const send = jest.fn().mockResolvedValue(bill);

    const report = await createCostPerAppSource(
      {
        ...depsWith(send, { linkedAccountId: '222222222222' }),
        costMetric: 'NormalizedUsageAmount',
      },
      fakeGetter(),
    ).getReport(MONTH);

    expect(send.mock.calls[0][0].input.Metrics).toEqual(['UnblendedCost']);
    expect(send.mock.calls[0][0].input.Filter).toEqual({
      Dimensions: { Key: 'LINKED_ACCOUNT', Values: ['222222222222'] },
    });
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
    expect(sizeAsks[0].get('query')).toContain(`[${HOUR - 1}s:1h]`);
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

  it('answers with the source that failed', async () => {
    const failedBill = jest.fn().mockRejectedValue(new Error('throttled'));
    const failedThanos: JsonGetter = async (url, source) =>
      source === 'thanos' ? { status: 'error' } : fakeGetter()(url, source);

    await expect(
      createCostPerAppSource(depsWith(failedBill), fakeGetter()).getReport(
        MONTH,
      ),
    ).rejects.toMatchObject({ source: 'aws-bill' });
    await expect(
      createCostPerAppSource(
        depsWith(jest.fn().mockResolvedValue(bill)),
        failedThanos,
      ).getReport(MONTH),
    ).rejects.toMatchObject({ source: 'thanos' });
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
