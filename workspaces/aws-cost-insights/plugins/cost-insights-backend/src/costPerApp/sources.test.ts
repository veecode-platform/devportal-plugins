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
import { databaseLoadQuery } from './databaseLoad';
import {
  costPerAppConfig,
  dayUsage,
  memoryCache,
  memoryUsageStore,
} from './fixtures';
import {
  appFromDatabase,
  appFromNamespace,
  CostPerAppDeps,
  createCostPerAppSource,
  databaseSizeQuery,
  fetchCostInputs,
  JsonGetter,
  monthWindow,
  openCostTotals,
  thanosInstant,
  thanosRange,
  volumeBytesQuery,
} from './sources';
import { CostSourceError } from './router';
import { DayUsage, utcDay } from './usageDays';

const MONTH = '2026-11';
const monthSpan = monthWindow(MONTH);
/** The month has ended, so every day of it is a closed day. */
const JANUARY_5 = Date.UTC(2027, 0, 5);
/** 05:00 UTC on 10 November: the month is in progress and yesterday is the 9th. */
const NOVEMBER_10_MORNING = Date.UTC(2026, 10, 10, 5);

const dayOf = (index: number) => utcDay(Date.UTC(2026, 10, 1 + index));

function billGroup(service: string, usageType: string, amount: string) {
  return {
    Keys: [service, usageType],
    Metrics: {
      UnblendedCost: { Amount: amount },
      AmortizedCost: { Amount: amount },
    },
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

/**
 * One closed day's OpenCost cost: app-a 1 dollar, app-b 2, the platform 0.75
 * (thanos and keda-operator), and OpenCost's own buckets. A 30-day month
 * therefore has app-a 30, app-b 60, and the platform 22.5 dollars.
 */
const DAY_COST = {
  'app-a-dev/app-a': 1,
  'app-b-dev/app-b': 2,
  'observability/thanos': 0.5,
  'keda/keda-operator': 0.25,
  'app-a-dev/__unallocated__': 0.25,
  __idle__: 1,
};

/** Active sessions per hour of a day: app-a 0.5 and app-b 1.5 on the two-vCPU server. */
function hourlyLoad(): DayUsage['databaseLoad'] {
  return Array.from({ length: 24 }, (_, hour) => [
    { datname: 'app-a_dev', hour, sessions: 0.5 },
    { datname: 'app-b_dev', hour, sessions: 1.5 },
  ]).flat();
}

/** A closed day with the cluster costs and the database and volume series of the fixture. */
function measuredDay(index: number, overrides: Partial<DayUsage> = {}) {
  return dayUsage(dayOf(index), {
    openCostDirect: DAY_COST,
    openCostWithIdle: DAY_COST,
    databaseMeasured: true,
    databaseByteHours: { 'app-a_dev': 24e9, 'app-b_dev': 24e9 },
    databaseLoad: hourlyLoad(),
    volumesMeasured: true,
    ...overrides,
  });
}

/** All 30 days of the month, each one measured, with overrides that may depend on the day. */
function fullMonth(
  overrides: (index: number) => Partial<DayUsage> = () => ({}),
) {
  return Array.from({ length: 30 }, (_, index) =>
    measuredDay(index, overrides(index)),
  );
}

function billCacheWith(
  cache: NonNullable<CostPerAppDeps['billCache']>['cache'],
  account = '111111111111',
): NonNullable<CostPerAppDeps['billCache']> {
  return { cache, ttlMs: 60_000, readTimeoutMs: 1_000, account };
}

function depsWith(
  send: jest.Mock,
  overrides: Partial<CostInsightsAwsConfigCostPerApp> = {},
  now = JANUARY_5,
): CostPerAppDeps {
  return {
    config: costPerAppConfig(overrides),
    costMetric: 'UnblendedCost',
    costExplorer: { send } as unknown as Pick<CostExplorerClient, 'send'>,
    now: () => now,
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

const NAMESPACE = '{app}-{environment}';
const DATABASE = '{app}_{environment}';

describe('app names from measured resources', () => {
  it('reads the app from a database name ending in the environment', () => {
    expect(appFromDatabase('app-c_dev', ['dev'], DATABASE)).toBe('app-c');
  });

  it('ignores system databases and other environments', () => {
    expect(appFromDatabase('postgres', ['dev'], DATABASE)).toBeUndefined();
    expect(appFromDatabase('app-c_prod', ['dev'], DATABASE)).toBeUndefined();
  });

  it('reads the app from a namespace, and never reads the shared apps namespace as an app', () => {
    expect(appFromNamespace('app-d-dev', ['dev'], NAMESPACE)).toBe('app-d');
    expect(appFromNamespace('apps-dev', ['dev'], NAMESPACE)).toBeUndefined();
    expect(appFromNamespace('kube-system', ['dev'], NAMESPACE)).toBeUndefined();
  });

  it('reads the app from the place that a template gives it', () => {
    const environments = ['dev', 'prod'];

    expect(
      appFromNamespace('prod-shop-ns', environments, '{environment}-{app}-ns'),
    ).toBe('shop');
    expect(
      appFromNamespace('shop-prod', environments, '{environment}-{app}-ns'),
    ).toBeUndefined();
    expect(
      appFromDatabase('app_shop_prod', environments, 'app_{app}_{environment}'),
    ).toBe('shop');
    expect(
      appFromDatabase('shop_prod', environments, 'app_{app}_{environment}'),
    ).toBeUndefined();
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

    const failure = thanosInstant(getter, 'http://thanos.example', 'up', 1);
    await expect(failure).rejects.toBeInstanceOf(CostSourceError);
    await expect(failure).rejects.toMatchObject({ source: 'thanos' });
    const range = thanosRange(
      getter,
      'http://thanos.example',
      'up',
      0,
      3600,
      3600,
    );
    await expect(range).rejects.toBeInstanceOf(CostSourceError);
    await expect(range).rejects.toMatchObject({ source: 'thanos' });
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

describe('fetchCostInputs', () => {
  it('counts a closed month by the days stored for it, and leaves out a day with no OpenCost data', async () => {
    const days = [
      ...Array.from({ length: 20 }, (_, index) => measuredDay(index)),
      dayUsage(dayOf(20), { openCostDirect: {}, openCostWithIdle: {} }),
    ];

    const inputs = await fetchCostInputs(
      depsWith(jest.fn().mockResolvedValue(bill)),
      MONTH,
      memoryUsageStore(days),
    );

    expect(inputs.coverage).toEqual({
      periodDays: 30,
      clusterDays: 20,
      databaseDays: 20,
      databaseLoadHours: 20 * 24,
      filesDays: 20,
    });
    expect(inputs.clusterAvailable).toBe(true);
  });

  it('counts the database and the files by the days each one was measured, and sizes the database over its own hours', async () => {
    const days = Array.from({ length: 30 }, (_, index) =>
      measuredDay(index, {
        databaseMeasured: index < 10,
        databaseByteHours: index < 10 ? { 'app-a_dev': 24e9 } : {},
        databaseLoad: index < 10 ? hourlyLoad() : [],
        volumesMeasured: index < 5,
        volumeByteHours: index < 5 ? { 'app-a-dev': 24 } : {},
      }),
    );

    const inputs = await fetchCostInputs(
      depsWith(jest.fn().mockResolvedValue(bill)),
      MONTH,
      memoryUsageStore(days),
    );

    expect(inputs.coverage).toEqual({
      periodDays: 30,
      clusterDays: 30,
      databaseDays: 10,
      databaseLoadHours: 10 * 24,
      filesDays: 5,
    });
    expect(inputs.database.sizeBytes).toEqual({ 'app-a': 1e9 });
    expect(inputs.files.available).toBe(true);
  });

  it('splits the stored database and volume usage by the names the templates give', async () => {
    const days = fullMonth(() => ({
      databaseByteHours: { 'prod_app-a': 24e9 },
      databaseLoad: Array.from({ length: 24 }, (_, hour) => ({
        datname: 'prod_app-a',
        hour,
        sessions: 1,
      })),
      volumeByteHours: { 'prod-app-a': 24 },
    }));

    const inputs = await fetchCostInputs(
      depsWith(jest.fn().mockResolvedValue(bill), {
        environments: ['prod'],
        namespaceTemplate: '{environment}-{app}',
        databaseTemplate: '{environment}_{app}',
      }),
      MONTH,
      memoryUsageStore(days),
    );

    expect(inputs.database.sizeBytes).toEqual({ 'app-a': 1e9 });
    expect(Object.keys(inputs.database.server?.usedByApp ?? {})).toEqual([
      'app-a',
    ]);
    expect(Object.keys(inputs.files.weights)).toEqual(['app-a']);
  });

  it('reads an open month only up to yesterday, and counts only those days as its period', async () => {
    const store = memoryUsageStore(
      Array.from({ length: 9 }, (_, index) => measuredDay(index)),
    );
    const getDays = jest.spyOn(store, 'getDays');

    const inputs = await fetchCostInputs(
      depsWith(jest.fn().mockResolvedValue(bill), {}, NOVEMBER_10_MORNING),
      MONTH,
      store,
    );

    expect(getDays).toHaveBeenCalledWith('2026-11-01', '2026-11-10');
    expect(inputs.coverage).toEqual({
      periodDays: 9,
      clusterDays: 9,
      databaseDays: 9,
      databaseLoadHours: 9 * 24,
      filesDays: 9,
    });
  });

  it('has no cluster data when no day of the month is stored, or none has OpenCost data', async () => {
    const send = jest.fn().mockResolvedValue(bill);

    const none = await fetchCostInputs(
      depsWith(send),
      MONTH,
      memoryUsageStore(),
    );
    const unmeasured = await fetchCostInputs(
      depsWith(send),
      MONTH,
      memoryUsageStore([
        dayUsage(dayOf(0), { openCostDirect: {}, openCostWithIdle: {} }),
      ]),
    );

    for (const inputs of [none, unmeasured]) {
      expect(inputs).toMatchObject({
        clusterAvailable: false,
        clusterDirect: {},
        coverage: {
          periodDays: 30,
          clusterDays: 0,
          databaseDays: 0,
          filesDays: 0,
        },
        database: { server: null },
        files: { available: false },
      });
    }
  });
});

describe('createCostPerAppSource', () => {
  it('builds each app from its own days, keeps the platform in its own line, and adds up to the bill', async () => {
    const send = jest.fn().mockResolvedValue(bill);

    const report = await createCostPerAppSource(
      depsWith(send),
      memoryUsageStore(fullMonth()),
    ).getReport(MONTH);

    expect(report.bill).toBe(toMicros(100));
    expect(report.rows.map(row => row.app)).toEqual(['app-a', 'app-b']);
    expect(report.rows[0].amounts.clusterDirect).toEqual({
      status: 'ok',
      amount: toMicros(30),
    });
    expect(report.rows[1].amounts.clusterDirect).toEqual({
      status: 'ok',
      amount: toMicros(60),
    });
    expect(report.platform.services).toEqual({
      status: 'ok',
      amount: toMicros(22.5),
    });
    expect(report.platform.sharedAws).toEqual({
      status: 'ok',
      amount: toMicros(6),
    });
    expect(report.platform.total).toBe(toMicros(28.5));
    expect(report.rows.every(row => row.total !== null)).toBe(true);
    const appTotals = report.rows.reduce(
      (sum, row) => sum + (row.total ?? 0),
      0,
    );
    expect(report.unassigned.total).not.toBeNull();
    expect(
      appTotals + (report.platform.total ?? 0) + (report.unassigned.total ?? 0),
    ).toBe(report.bill);
  });

  it('reads every page of the bill, for the whole month', async () => {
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
      memoryUsageStore(),
    ).getReport(MONTH);

    expect(report.bill).toBe(toMicros(100));
    expect(send.mock.calls[0][0].input.TimePeriod).toEqual({
      Start: '2026-11-01',
      End: '2026-12-01',
    });
    expect(send.mock.calls[1][0].input.NextPageToken).toBe('page-2');
  });

  it('reads the bill in dollars when the configured metric counts usage', async () => {
    const send = jest.fn().mockResolvedValue(bill);

    const report = await createCostPerAppSource(
      { ...depsWith(send), costMetric: 'NormalizedUsageAmount' },
      memoryUsageStore(),
    ).getReport(MONTH);

    expect(send.mock.calls[0][0].input.Metrics).toEqual(['UnblendedCost']);
    expect(report.bill).toBe(toMicros(100));
  });

  it('splits the database by the size of each database, and shows the size averaged over the hours measured', async () => {
    const hours = monthSpan.days * 24;
    // app-a holds 2 GB all month; app-b holds 2 GB for the month's last day.
    const days = fullMonth(
      (index): Partial<DayUsage> => ({
        databaseByteHours:
          index === 29
            ? { 'app-a_dev': 48e9, 'app-b_dev': 48e9 }
            : { 'app-a_dev': 48e9 },
      }),
    );

    const report = await createCostPerAppSource(
      depsWith(jest.fn().mockResolvedValue(bill)),
      memoryUsageStore(days),
    ).getReport(MONTH);

    const detail = (app: string) =>
      report.rows.find(row => row.app === app)?.database;
    expect(detail('app-a')?.sizeBytes).toBe(2e9);
    expect(detail('app-b')?.sizeBytes).toBeCloseTo((2e9 * 24) / hours);
    expect(detail('app-a')?.data).toBe(toMicros((4 * hours) / (hours + 24)));
  });

  it.each([
    [0, 'unavailable'],
    [1, 'ok'],
  ])(
    'with load samples on %s of the 30 days, answers the database lines as %s',
    async (sampledDays, status) => {
      const days = fullMonth(index => ({
        databaseLoad: index < sampledDays ? hourlyLoad() : [],
      }));

      const report = await createCostPerAppSource(
        depsWith(jest.fn().mockResolvedValue(bill)),
        memoryUsageStore(days),
      ).getReport(MONTH);

      expect(report.databaseServer !== null).toBe(status === 'ok');
      expect(report.coverage).toMatchObject({
        databaseDays: 30,
        databaseLoadHours: sampledDays * 24,
      });
      expect(report.rows.map(row => row.amounts.database.status)).toEqual([
        status,
        status,
      ]);
    },
  );

  it('leaves the database server unmeasured when no day has a database series, even with load samples', async () => {
    const days = fullMonth(() => ({
      databaseMeasured: false,
      databaseByteHours: {},
    }));

    const report = await createCostPerAppSource(
      depsWith(jest.fn().mockResolvedValue(bill)),
      memoryUsageStore(days),
    ).getReport(MONTH);

    expect(report.databaseServer).toBeNull();
  });

  it('keeps the rest of the report when no vCPU count is configured, leaving only the database line unavailable', async () => {
    const report = await createCostPerAppSource(
      depsWith(jest.fn().mockResolvedValue(bill), { databaseVcpus: undefined }),
      memoryUsageStore(fullMonth()),
    ).getReport(MONTH);

    expect(report.databaseServer).toBeNull();
    expect(report.rows.map(row => row.app)).toEqual(['app-a', 'app-b']);
    expect(
      report.rows.every(row => row.amounts.database.status === 'unavailable'),
    ).toBe(true);
    expect(
      report.rows.every(row => row.amounts.clusterDirect.status === 'ok'),
    ).toBe(true);
    expect(report.platform).toEqual({
      services: { status: 'ok', amount: toMicros(22.5) },
      sharedAws: { status: 'ok', amount: toMicros(6) },
      total: toMicros(28.5),
    });
  });

  it('keeps a volume that only the shared apps namespace holds in not assigned, with the files line measured', async () => {
    const report = await createCostPerAppSource(
      depsWith(jest.fn().mockResolvedValue(bill)),
      memoryUsageStore(
        fullMonth(() => ({ volumeByteHours: { 'apps-dev': 99 * 24 } })),
      ),
    ).getReport(MONTH);

    expect(report.unassigned.amounts.files).toEqual({
      status: 'ok',
      amount: toMicros(2),
    });
    expect(report.rows.every(row => row.amounts.files.status === 'ok')).toBe(
      true,
    );
  });

  it('keeps an app whose name is also an object property', async () => {
    const report = await createCostPerAppSource(
      depsWith(jest.fn().mockResolvedValue(bill)),
      memoryUsageStore([
        dayUsage(dayOf(0), {
          openCostDirect: { 'constructor-dev/constructor': 20 },
        }),
      ]),
    ).getReport(MONTH);

    expect(
      report.rows.find(row => row.app === 'constructor')?.amounts.clusterDirect,
    ).toEqual({ status: 'ok', amount: toMicros(20) });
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
        memoryUsageStore(),
      ).getReport(MONTH);

      expect(send.mock.calls[0][0].input.Filter).toEqual(filter);
    },
  );

  it('reads the month bill from the cache on a second report of the month', async () => {
    const send = jest.fn().mockResolvedValue(bill);
    const cache = memoryCache(new Map());
    const source = createCostPerAppSource(
      { ...depsWith(send), billCache: billCacheWith(cache) },
      memoryUsageStore(fullMonth()),
    );

    const first = await source.getReport(MONTH);
    const second = await source.getReport(MONTH);

    expect(send).toHaveBeenCalledTimes(1);
    expect(first.bill).toBe(toMicros(100));
    expect(second.bill).toBe(toMicros(100));
  });

  it('ignores a cached value that is not bill lines, and reads the bill again', async () => {
    const send = jest.fn().mockResolvedValue(bill);
    const entries = new Map<string, string>();
    const source = createCostPerAppSource(
      {
        ...depsWith(send),
        billCache: billCacheWith(memoryCache(entries)),
      },
      memoryUsageStore(fullMonth()),
    );
    await source.getReport(MONTH);
    for (const key of entries.keys()) {
      entries.set(key, JSON.stringify({ unexpected: true }));
    }

    const report = await source.getReport(MONTH);

    expect(send).toHaveBeenCalledTimes(2);
    expect(report.bill).toBe(toMicros(100));
  });

  it('still answers the report when the cache fails to read or to write', async () => {
    const send = jest.fn().mockResolvedValue(bill);
    const broken = {
      get: async () => {
        throw new Error('cache down');
      },
      set: async () => {
        throw new Error('cache down');
      },
    };

    const report = await createCostPerAppSource(
      { ...depsWith(send), billCache: billCacheWith(broken) },
      memoryUsageStore(fullMonth()),
    ).getReport(MONTH);

    expect(report.bill).toBe(toMicros(100));
    expect(report.rows.map(row => row.app)).toEqual(['app-a', 'app-b']);
  });

  it("keeps another credentials account's bill apart in a shared cache", async () => {
    const cache = memoryCache(new Map());
    const otherBill = {
      ResultsByTime: [
        {
          Groups: [
            billGroup('Amazon Elastic File System', 'TimedStorage', '37'),
          ],
        },
      ],
    };
    const first = jest.fn().mockResolvedValue(bill);
    const second = jest.fn().mockResolvedValue(otherBill);

    const firstReport = await createCostPerAppSource(
      { ...depsWith(first), billCache: billCacheWith(cache, '111111111111') },
      memoryUsageStore(fullMonth()),
    ).getReport(MONTH);
    const secondReport = await createCostPerAppSource(
      { ...depsWith(second), billCache: billCacheWith(cache, '222222222222') },
      memoryUsageStore(fullMonth()),
    ).getReport(MONTH);

    expect(firstReport.bill).toBe(toMicros(100));
    expect(secondReport.bill).toBe(toMicros(37));
    expect(second).toHaveBeenCalledTimes(1);
  });

  it('reads the bill from Cost Explorer when the cache does not answer in time', async () => {
    const send = jest.fn().mockResolvedValue(bill);
    const stalled = {
      get: () => new Promise<undefined>(() => {}),
      set: async () => {},
    };

    const report = await createCostPerAppSource(
      {
        ...depsWith(send),
        billCache: { ...billCacheWith(stalled), readTimeoutMs: 10 },
      },
      memoryUsageStore(fullMonth()),
    ).getReport(MONTH);

    expect(report.bill).toBe(toMicros(100));
    expect(send).toHaveBeenCalledTimes(1);
  });

  it('answers with the source that failed when the bill cannot be read', async () => {
    const send = jest.fn().mockRejectedValue(new Error('throttled'));
    const source = createCostPerAppSource(depsWith(send), memoryUsageStore());

    const failure = source.getReport(MONTH);
    await expect(failure).rejects.toBeInstanceOf(CostSourceError);
    await expect(failure).rejects.toMatchObject({ source: 'aws-bill' });
  });
});

describe('the cluster in the report', () => {
  const clusterBill = {
    ResultsByTime: [
      {
        Groups: [
          billGroup('Amazon Elastic Compute Cloud - Compute', 'BoxUsage', '60'),
          billGroup('EC2 - Other', 'EBS:VolumeUsage', '9'),
          billGroup(
            'Amazon Elastic Container Service for Kubernetes',
            'ClusterUsage',
            '30',
          ),
          billGroup('Amazon Elastic Kubernetes Service', 'ClusterUsage', '1'),
        ],
      },
    ],
  };

  it('takes its cost from the bill and its use from the measured days', async () => {
    const withIdle = {
      ...DAY_COST,
      'app-a-dev/app-a': 2,
      'app-b-dev/app-b': 4,
      __idle__: 0,
    };
    const report = await createCostPerAppSource(
      depsWith(jest.fn().mockResolvedValue(clusterBill)),
      memoryUsageStore(fullMonth(() => ({ openCostWithIdle: withIdle }))),
    ).getReport(MONTH);

    expect(report.cluster.machines).toBe(toMicros(60));
    expect(report.cluster.controlPlane).toBe(toMicros(31));
    // A day's capacity is 7 dollars: apps 3, platform 0.75, unlabelled 0.25,
    // and the 3 left are idle.
    const { usage } = report.cluster;
    expect(usage?.apps).toBeCloseTo(3 / 7);
    expect(usage?.platform).toBeCloseTo(0.75 / 7);
    expect(usage?.other).toBeCloseTo(0.25 / 7);
    expect(usage?.idle).toBeCloseTo(3 / 7);
    expect(usage?.platformNamespaces.map(entry => entry.namespace)).toEqual([
      'observability',
      'keda',
    ]);
    expect(usage?.platformNamespaces[0].share).toBeCloseTo(0.5 / 7);
  });

  it('keeps the cost and has no use when no day is measured', async () => {
    const report = await createCostPerAppSource(
      depsWith(jest.fn().mockResolvedValue(clusterBill)),
      memoryUsageStore(),
    ).getReport(MONTH);

    expect(report.cluster).toEqual({
      machines: toMicros(60),
      controlPlane: toMicros(31),
      usage: null,
    });
  });
});

describe('the price of the cluster lines', () => {
  /**
   * A day of 7 dollars at OpenCost's price: app-a 1 used and 1 idle, app-b 2
   * and 2, the platform 0.75, unlabelled 0.25. The __idle__ bucket repeats
   * idle that is already shared in. A 30-day month is 210 dollars.
   */
  const idleDay = {
    openCostDirect: DAY_COST,
    openCostWithIdle: {
      ...DAY_COST,
      'app-a-dev/app-a': 2,
      'app-b-dev/app-b': 4,
    },
  };

  /** 50 dollars of other services, 6 of them shared, plus the EC2 machines when the bill has them. */
  function reportWith(
    machines: string | null,
    days: DayUsage[],
    costMetric = 'AmortizedCost',
  ) {
    const groups = [
      billGroup('Amazon Elastic Load Balancing', 'LoadBalancerUsage', '6'),
      billGroup('EC2 - Other', 'EBS:VolumeUsage', '44'),
    ];
    if (machines !== null) {
      groups.push(
        billGroup(
          'Amazon Elastic Compute Cloud - Compute',
          'BoxUsage',
          machines,
        ),
      );
    }
    return createCostPerAppSource(
      {
        ...depsWith(
          jest.fn().mockResolvedValue({ ResultsByTime: [{ Groups: groups }] }),
        ),
        costMetric,
      },
      memoryUsageStore(days),
    ).getReport(MONTH);
  }

  type Report = Awaited<ReturnType<typeof reportWith>>;

  /** The cluster lines in dollars; a line with no measurement is null. */
  function clusterLines(report: Report) {
    const dollars = (line: Report['platform']['services']) =>
      line.status === 'ok' ? line.amount / 1e6 : null;
    return {
      apps: Object.fromEntries(
        report.rows.map(({ app, amounts }) => [
          app,
          [dollars(amounts.clusterDirect), dollars(amounts.idle)],
        ]),
      ),
      platform: dollars(report.platform.services),
    };
  }

  function sumOfParts(report: Report) {
    return [...report.rows, report.platform, report.unassigned].reduce(
      (sum, part) => sum + (part.total ?? NaN),
      0,
    );
  }

  const atOpenCostPrice = {
    apps: { 'app-a': [30, 30], 'app-b': [60, 60] },
    platform: 22.5,
  };

  it('follows the bill when its machines cost less than OpenCost says, and leaves the difference in not assigned', async () => {
    const report = await reportWith(
      '105',
      fullMonth(() => idleDay),
    );

    expect(clusterLines(report)).toEqual({
      apps: { 'app-a': [15, 15], 'app-b': [30, 30] },
      platform: 11.25,
    });
    expect(report.bill).toBe(toMicros(155));
    // 155 less the apps' 90, the platform's 11.25 and the shared 6.
    expect(report.unassigned.total).toBe(toMicros(47.75));
  });

  it('compares the measured days with their part of the machines, not with the whole month', async () => {
    const report = await reportWith(
      '105',
      Array.from({ length: 10 }, (_, index) => measuredDay(index, idleDay)),
    );

    expect(clusterLines(report)).toEqual({
      apps: { 'app-a': [5, 5], 'app-b': [10, 10] },
      platform: 3.75,
    });
  });

  it.each([
    ['the bill has no EC2 machine', null],
    ['the account also runs machines outside the cluster', '500'],
  ])("keeps OpenCost's price when %s", async (_, machines) => {
    const report = await reportWith(
      machines,
      fullMonth(() => idleDay),
    );

    expect(clusterLines(report)).toEqual(atOpenCostPrice);
  });

  it.each(['UnblendedCost', 'NetUnblendedCost', 'BlendedCost'])(
    "keeps OpenCost's price with %s, which leaves plan fees out of the machines",
    async costMetric => {
      const report = await reportWith(
        '105',
        fullMonth(() => idleDay),
        costMetric,
      );

      expect(clusterLines(report)).toEqual(atOpenCostPrice);
    },
  );

  describe('in the month in progress', () => {
    /** The month's lines, and the machines of each day of November on the bill. */
    function openReport(machinesByDay: number[], days: DayUsage[]) {
      const EC2 = 'Amazon Elastic Compute Cloud - Compute';
      const total = machinesByDay.reduce((sum, day) => sum + day, 0);
      const send = jest.fn(async command => ({
        ResultsByTime:
          command.input.Granularity === 'DAILY'
            ? machinesByDay.map((amount, index) => ({
                TimePeriod: { Start: dayOf(index) },
                Groups: [
                  {
                    // A day of 0 stands for one whose machines are not billed yet.
                    Keys: [amount > 0 ? EC2 : 'Amazon Simple Storage Service'],
                    Metrics: { AmortizedCost: { Amount: String(amount) } },
                  },
                ],
              }))
            : [{ Groups: [billGroup(EC2, 'BoxUsage', String(total))] }],
      }));
      return createCostPerAppSource(
        {
          ...depsWith(send as unknown as jest.Mock, {}, NOVEMBER_10_MORNING),
          costMetric: 'AmortizedCost',
        },
        memoryUsageStore(days),
      ).getReport(MONTH);
    }

    const nineDays = Array.from({ length: 9 }, (_, index) =>
      measuredDay(index, idleDay),
    );

    it('compares only the days that both have, without the last day of the bill', async () => {
      // Two whole days at half of OpenCost's 7 dollars, and a third one that has just begun.
      const report = await openReport([3.5, 3.5, 0.2], nineDays);

      expect(clusterLines(report)).toEqual({
        apps: { 'app-a': [4.5, 4.5], 'app-b': [9, 9] },
        platform: 3.375,
      });
    });

    it('leaves out the days whose machines are not on the bill yet', async () => {
      const report = await openReport([3.5, 3.5, 3.5, 0, 0], nineDays);

      expect(clusterLines(report).apps['app-a']).toEqual([4.5, 4.5]);
    });

    it("keeps OpenCost's price when a late bill has no discount", async () => {
      const report = await openReport([7, 7, 7], nineDays);

      expect(clusterLines(report).apps['app-a']).toEqual([9, 9]);
    });

    it("keeps OpenCost's price while the bill has no whole day", async () => {
      const report = await openReport([0.2], nineDays);

      expect(clusterLines(report).apps['app-a']).toEqual([9, 9]);
    });
  });

  it('keeps a measured cluster with no cost at zero', async () => {
    const free = { 'app-a-dev/app-a': 0 };
    const report = await reportWith('105', [
      measuredDay(0, { openCostDirect: free, openCostWithIdle: free }),
    ]);

    expect(clusterLines(report).apps['app-a']).toEqual([0, 0]);
  });

  it.each([null, '33.333333', '105', '500'])(
    'adds up to the bill to the micro with machines at %s',
    async machines => {
      const report = await reportWith(
        machines,
        fullMonth(() => idleDay),
      );

      expect(sumOfParts(report)).toBe(report.bill);
    },
  );
});

describe('getBill', () => {
  const dailyPage = (days: Record<string, Record<string, string>>) => ({
    ResultsByTime: Object.entries(days).map(([date, services]) => ({
      TimePeriod: { Start: date },
      Groups: Object.entries(services).map(([service, amount]) => ({
        Keys: [service],
        Metrics: { UnblendedCost: { Amount: amount } },
      })),
    })),
  });
  const PERIOD = { from: '2026-10-01', to: '2026-11-01' };

  it('reads every page by day and service, joins a day split between pages, and leaves out a day with no charge', async () => {
    const send = jest
      .fn()
      .mockResolvedValueOnce({
        ...dailyPage({ '2026-10-02': { Tax: '1' } }),
        NextPageToken: 'next',
      })
      .mockResolvedValueOnce(
        dailyPage({
          '2026-10-01': { Tax: '3' },
          '2026-10-02': { 'Amazon EC2': '2' },
          '2026-10-03': {},
        }),
      );

    const days = await createCostPerAppSource(
      depsWith(send, { linkedAccountId: '222222222222' }),
      memoryUsageStore(),
    ).getBill(PERIOD);

    expect(days).toEqual([
      {
        date: '2026-10-01',
        services: [{ service: 'Tax', amount: toMicros(3) }],
      },
      {
        date: '2026-10-02',
        services: [
          { service: 'Tax', amount: toMicros(1) },
          { service: 'Amazon EC2', amount: toMicros(2) },
        ],
      },
    ]);
    expect(send.mock.calls.map(([command]) => command.input)).toEqual([
      expect.objectContaining({
        NextPageToken: undefined,
        Granularity: 'DAILY',
        TimePeriod: { Start: '2026-10-01', End: '2026-11-01' },
        Filter: {
          Dimensions: { Key: 'LINKED_ACCOUNT', Values: ['222222222222'] },
        },
      }),
      expect.objectContaining({ NextPageToken: 'next' }),
    ]);
  });

  it('asks Cost Explorer once for a period it has in the cache', async () => {
    const send = jest
      .fn()
      .mockResolvedValue(dailyPage({ '2026-10-01': { Tax: '3' } }));
    const source = createCostPerAppSource(
      {
        ...depsWith(send),
        billCache: billCacheWith(memoryCache(new Map())),
      },
      memoryUsageStore(),
    );

    const first = await source.getBill(PERIOD);
    const second = await source.getBill(PERIOD);
    await source.getBill({ from: '2026-10-01', to: '2026-10-15' });

    expect(second).toEqual(first);
    expect(send).toHaveBeenCalledTimes(2);
  });

  it('reads the lines and the days of the open month together, so the report and the days agree', async () => {
    let total = 100;
    const send = jest.fn(async command => {
      const amount = String(total);
      return command.input.Granularity === 'DAILY'
        ? dailyPage({ '2026-11-01': { 'Amazon EC2': amount } })
        : {
            ResultsByTime: [
              { Groups: [billGroup('Amazon EC2', 'BoxUsage', amount)] },
            ],
          };
    });
    const source = createCostPerAppSource(
      {
        ...depsWith(send as unknown as jest.Mock, {}, NOVEMBER_10_MORNING),
        billCache: billCacheWith(memoryCache(new Map())),
      },
      memoryUsageStore(),
    );

    const report = await source.getReport(MONTH);
    // The bill grows between the two requests of the page.
    total = 130;
    const days = await source.getBill({ from: '2026-11-01', to: '2026-12-01' });

    expect(report.bill).toBe(toMicros(100));
    expect(days).toEqual([
      {
        date: '2026-11-01',
        services: [{ service: 'Amazon EC2', amount: toMicros(100) }],
      },
    ]);
    expect(send).toHaveBeenCalledTimes(2);
  });

  it('keeps the report of the open month when only the days cannot be read', async () => {
    const send = jest.fn(async command => {
      if (command.input.Granularity === 'DAILY') {
        throw new Error('throttled');
      }
      return {
        ResultsByTime: [
          { Groups: [billGroup('Amazon EC2', 'BoxUsage', '100')] },
        ],
      };
    });
    const source = createCostPerAppSource(
      depsWith(send as unknown as jest.Mock, {}, NOVEMBER_10_MORNING),
      memoryUsageStore(),
    );

    const report = await source.getReport(MONTH);

    expect(report.bill).toBe(toMicros(100));
    await expect(
      source.getBill({ from: '2026-11-01', to: '2026-12-01' }),
    ).rejects.toMatchObject({ source: 'aws-bill' });
  });

  it('names the bill as the source that failed', async () => {
    const source = createCostPerAppSource(
      depsWith(jest.fn().mockRejectedValue(new Error('throttled'))),
      memoryUsageStore(),
    );

    await expect(source.getBill(PERIOD)).rejects.toMatchObject({
      source: 'aws-bill',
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
    expect(databaseSizeQuery(['dev'], DATABASE, 'job="pg"', '2591999s')).toBe(
      'sum_over_time(avg_over_time(pg_database_size_bytes{datname=~"^[a-z][a-z0-9-]{1,32}[a-z0-9]_(dev)$", job="pg"}[1h])[2591999s:1h])',
    );
  });

  it('asks for the databases that the template names', () => {
    expect(
      databaseSizeQuery(['dev', 'prod'], '{environment}_{app}', '', '1h'),
    ).toContain('{datname=~"^(dev|prod)_[a-z][a-z0-9-]{1,32}[a-z0-9]$"}');
  });
});
