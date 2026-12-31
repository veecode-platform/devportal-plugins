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

import { createHash } from 'crypto';
import { costPerAppConfig } from './fixtures';
import { databaseLoadQuery } from './databaseLoad';
import { fetchDayUsage, usageSourceKey } from './dayFetch';
import { CostSourceError } from './router';
import { databaseSizeQuery, JsonGetter, volumeBytesQuery } from './sources';

const DAY = '2026-12-15';
const DAY_START = Date.UTC(2026, 11, 15) / 1000;
const DAY_END = DAY_START + 86_400;

type Answers = {
  direct?: unknown;
  idle?: unknown;
  sizes?: unknown[];
  volumes?: unknown[];
  load?: unknown[];
};

/**
 * Stands in for OpenCost and Thanos for one day. Records every request, and
 * the most calls that were ever in flight at once.
 */
function dayGetter(answers: Answers = {}) {
  const calls: URL[] = [];
  let inFlight = 0;
  let maxInFlight = 0;
  const getter: JsonGetter = async url => {
    const parsed = new URL(url);
    calls.push(parsed);
    inFlight += 1;
    maxInFlight = Math.max(maxInFlight, inFlight);
    await Promise.resolve();
    inFlight -= 1;

    if (parsed.pathname.endsWith('/allocation/compute')) {
      return {
        data: [
          parsed.searchParams.get('shareIdle') === 'true'
            ? answers.idle ?? {
                'app-a-dev/app-a': { totalCost: 14 },
                'observability/thanos': { totalCost: 7 },
              }
            : answers.direct ?? {
                'app-a-dev/app-a': { totalCost: 10 },
                'observability/thanos': { totalCost: 5 },
                __idle__: { totalCost: 3 },
              },
        ],
      };
    }
    if (parsed.pathname.endsWith('/api/v1/query_range')) {
      return {
        status: 'success',
        data: { resultType: 'matrix', result: answers.load ?? [] },
      };
    }
    const query = parsed.searchParams.get('query') ?? '';
    const result = query.includes('pg_database_size_bytes')
      ? answers.sizes ?? []
      : answers.volumes ?? [];
    return { status: 'success', data: { result } };
  };
  return {
    getter,
    calls,
    maxInFlight: () => maxInFlight,
    onThanos: () => calls.filter(url => url.hostname === 'thanos.example'),
  };
}

const instantCalls = (calls: URL[]) =>
  calls.filter(url => url.pathname.endsWith('/api/v1/query'));
const rangeCalls = (calls: URL[]) =>
  calls.filter(url => url.pathname.endsWith('/api/v1/query_range'));

describe('fetchDayUsage', () => {
  it('reads the day from OpenCost without and with shared idle, over that day only', async () => {
    const { getter, calls } = dayGetter();

    const usage = await fetchDayUsage(costPerAppConfig(), DAY, getter);

    const [direct, withIdle] = calls.filter(url =>
      url.pathname.endsWith('/allocation/compute'),
    );
    expect(direct.searchParams.get('window')).toBe(
      '2026-12-15T00:00:00Z,2026-12-16T00:00:00Z',
    );
    expect(direct.searchParams.get('aggregate')).toBe(
      'namespace,label:app.kubernetes.io/part-of',
    );
    expect(direct.searchParams.get('accumulate')).toBe('true');
    expect(direct.searchParams.get('shareIdle')).toBe('false');
    expect(direct.searchParams.get('includeIdle')).toBeNull();
    expect(withIdle.searchParams.get('shareIdle')).toBe('true');
    expect(withIdle.searchParams.get('includeIdle')).toBe('true');
    expect(usage).toMatchObject({
      day: DAY,
      openCostDirect: {
        'app-a-dev/app-a': 10,
        'observability/thanos': 5,
        __idle__: 3,
      },
      openCostWithIdle: { 'app-a-dev/app-a': 14, 'observability/thanos': 7 },
    });
  });

  it("asks Thanos for the day's database size and volume bytes at the day's end, with the server selector", async () => {
    const selector = 'job="postgres-exporter-example"';
    const template = '{environment}_{app}';
    const { getter, calls } = dayGetter();

    await fetchDayUsage(
      costPerAppConfig({
        environments: ['prod'],
        databaseTemplate: template,
        databaseMetricSelector: selector,
      }),
      DAY,
      getter,
    );

    const [size, volume] = instantCalls(calls);
    expect(size.searchParams.get('time')).toBe(String(DAY_END));
    expect(size.searchParams.get('query')).toBe(
      databaseSizeQuery(['prod'], template, selector, '86399s'),
    );
    expect(volume.searchParams.get('time')).toBe(String(DAY_END));
    expect(volume.searchParams.get('query')).toBe(
      volumeBytesQuery('efs-apps', '86399s'),
    );
  });

  it('asks for no volumes without a storage class, and marks the files of the day as not measured', async () => {
    const { getter, onThanos } = dayGetter({
      volumes: [{ metric: { namespace: 'app-a-dev' }, value: [0, '4000'] }],
    });

    const usage = await fetchDayUsage(
      costPerAppConfig({ volumeStorageClass: undefined }),
      DAY,
      getter,
    );

    expect(
      onThanos().filter(url =>
        url.searchParams.get('query')?.includes('kubelet_volume'),
      ),
    ).toEqual([]);
    expect(usage).toMatchObject({
      volumesMeasured: false,
      volumeByteHours: {},
    });
  });

  it('asks Thanos for one active-session point per hour, from an hour after the day starts up to its end', async () => {
    const selector = 'job="postgres-exporter-example"';
    const { getter, calls } = dayGetter();

    await fetchDayUsage(
      costPerAppConfig({ databaseMetricSelector: selector }),
      DAY,
      getter,
    );

    const [load] = rangeCalls(calls);
    expect(load.searchParams.get('start')).toBe(String(DAY_START + 3600));
    expect(load.searchParams.get('end')).toBe(String(DAY_END));
    expect(load.searchParams.get('step')).toBe('3600');
    expect(load.searchParams.get('query')).toBe(databaseLoadQuery(selector));
  });

  it('reads one Thanos query at a time, and asks Thanos to refuse a partial answer', async () => {
    const { getter, maxInFlight, onThanos } = dayGetter();

    await fetchDayUsage(costPerAppConfig(), DAY, getter);

    expect(maxInFlight()).toBe(1);
    expect(
      onThanos().map(url => url.searchParams.get('partial_response')),
    ).toEqual(['false', 'false', 'false']);
  });

  it('stores each load point under the hour it covers, which is the hour before the point', async () => {
    const { getter } = dayGetter({
      load: [
        {
          metric: { datname: 'app-a_dev' },
          values: [
            [DAY_START + 3600, '0.5'],
            [DAY_END, '1.5'],
          ],
        },
      ],
    });

    const usage = await fetchDayUsage(costPerAppConfig(), DAY, getter);

    expect(usage.databaseLoad).toEqual([
      { datname: 'app-a_dev', hour: 0, sessions: 0.5 },
      { datname: 'app-a_dev', hour: 23, sessions: 1.5 },
    ]);
  });

  it('drops a load point or a size that is not a number', async () => {
    const { getter } = dayGetter({
      load: [
        {
          metric: { datname: 'app-a_dev' },
          values: [
            [DAY_START + 3600, 'NaN'],
            [DAY_START + 7200, '1'],
          ],
        },
      ],
      sizes: [
        { metric: { datname: 'app-a_dev' }, value: [0, '1000'] },
        { metric: { datname: 'app-a_dev' }, value: [0, 'NaN'] },
        { metric: { datname: 'app-b_dev' }, value: [0, '2000'] },
      ],
    });

    const usage = await fetchDayUsage(costPerAppConfig(), DAY, getter);

    expect(usage.databaseLoad).toEqual([
      { datname: 'app-a_dev', hour: 1, sessions: 1 },
    ]);
    expect(usage.databaseByteHours).toEqual({
      'app-a_dev': 1000,
      'app-b_dev': 2000,
    });
  });

  it('marks the day measured for each source that answered with series', async () => {
    const { getter } = dayGetter({
      sizes: [],
      volumes: [
        { metric: { namespace: 'apps-dev' }, value: [0, '99'] },
        { metric: { namespace: 'app-a-dev' }, value: [0, '4000'] },
      ],
    });

    const usage = await fetchDayUsage(costPerAppConfig(), DAY, getter);

    expect(usage).toMatchObject({
      databaseMeasured: false,
      databaseByteHours: {},
      volumesMeasured: true,
      volumeByteHours: { 'apps-dev': 99, 'app-a-dev': 4000 },
    });
  });

  it('does not mark a day measured by a series whose every value is not a number', async () => {
    const { getter } = dayGetter({
      sizes: [{ metric: { datname: 'app-a_dev' }, value: [0, 'NaN'] }],
      volumes: [{ metric: { namespace: 'app-a-dev' }, value: [0, 'NaN'] }],
    });

    const usage = await fetchDayUsage(costPerAppConfig(), DAY, getter);

    expect(usage).toMatchObject({
      databaseMeasured: false,
      databaseByteHours: {},
      volumesMeasured: false,
      volumeByteHours: {},
    });
  });

  it('fails the day when a Thanos read fails, so no part of a day is stored', async () => {
    const answer = dayGetter().getter;
    const getter: JsonGetter = async (url, source) =>
      new URL(url).pathname.endsWith('/query_range')
        ? { status: 'error' }
        : answer(url, source);

    const failure = fetchDayUsage(costPerAppConfig(), DAY, getter);

    await expect(failure).rejects.toBeInstanceOf(CostSourceError);
    await expect(failure).rejects.toMatchObject({ source: 'thanos' });
  });

  it.each([
    [{ opencostBaseUrl: undefined }, 'opencost'],
    [{ thanosBaseUrl: undefined }, 'thanos'],
  ] as const)(
    'refuses a day without its address (%j)',
    async (overrides, source) => {
      const failure = fetchDayUsage(
        costPerAppConfig(overrides),
        DAY,
        dayGetter().getter,
      );

      await expect(failure).rejects.toBeInstanceOf(CostSourceError);
      await expect(failure).rejects.toMatchObject({ source });
    },
  );
});

describe('usageSourceKey', () => {
  it('is a sha256 hex, and the same for the same settings', () => {
    const key = usageSourceKey(costPerAppConfig());

    expect(key).toMatch(/^[0-9a-f]{64}$/);
    expect(usageSourceKey(costPerAppConfig())).toBe(key);
  });

  it('keeps the days that an install with no storage class already stored', () => {
    const stored = createHash('sha256')
      .update(
        JSON.stringify([
          'http://opencost.example',
          'http://thanos.example',
          'app.kubernetes.io/part-of',
          ['dev'],
          '',
          'efs-apps',
        ]),
      )
      .digest('hex');

    expect(
      usageSourceKey(costPerAppConfig({ volumeStorageClass: undefined })),
    ).toBe(stored);
  });

  it('does not change with the namespace template, since a stored day keeps every namespace', () => {
    expect(
      usageSourceKey(
        costPerAppConfig({ namespaceTemplate: '{environment}-{app}' }),
      ),
    ).toBe(usageSourceKey(costPerAppConfig()));
  });

  it.each([
    ['the OpenCost address', { opencostBaseUrl: 'http://other-opencost' }],
    ['the Thanos address', { thanosBaseUrl: 'http://other-thanos' }],
    ['the OpenCost label key', { opencostLabelKey: 'team' }],
    ['the environments', { environments: ['prod'] }],
    ['the database metric selector', { databaseMetricSelector: 'job="pg"' }],
    ['the volume storage class', { volumeStorageClass: 'efs-other' }],
    ['the database template', { databaseTemplate: '{environment}_{app}' }],
  ])('changes when %s changes', (_label, change) => {
    expect(usageSourceKey(costPerAppConfig(change))).not.toBe(
      usageSourceKey(costPerAppConfig()),
    );
  });
});
