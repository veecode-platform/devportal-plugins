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

import { dayUsage } from './fixtures';
import {
  combineDays,
  daysBetween,
  namespaceTotals,
  parseDayUsage,
} from './usageDays';

describe('combineDays', () => {
  it('adds up the measured days, and leaves out a day with no OpenCost data', () => {
    const period = combineDays([
      dayUsage('2026-12-02', {
        openCostDirect: { 'app-a-dev/app-a': 2 },
        openCostWithIdle: { 'app-a-dev/app-a': 3 },
        databaseByteHours: { 'app-a_dev': 5 },
        databaseMeasured: true,
        volumeByteHours: { 'app-a-dev': 7 },
        volumesMeasured: true,
      }),
      dayUsage('2026-12-01', {
        openCostDirect: { 'app-a-dev/app-a': 1, 'observability/thanos': 4 },
        openCostWithIdle: { 'app-a-dev/app-a': 1, 'observability/thanos': 4 },
        databaseByteHours: { 'app-a_dev': 3 },
        databaseMeasured: true,
      }),
      dayUsage('2026-12-03', {
        openCostDirect: {},
        openCostWithIdle: {},
        databaseByteHours: { 'app-a_dev': 100 },
        databaseMeasured: true,
        volumeByteHours: { 'app-a-dev': 100 },
        volumesMeasured: true,
      }),
    ]);

    expect(period).toMatchObject({
      clusterDays: 2,
      databaseDays: 2,
      filesDays: 1,
      openCostDirect: { 'app-a-dev/app-a': 3, 'observability/thanos': 4 },
      openCostWithIdle: { 'app-a-dev/app-a': 4, 'observability/thanos': 4 },
      databaseByteHours: { 'app-a_dev': 8 },
      volumeByteHours: { 'app-a-dev': 7 },
    });
  });

  it("keeps an app's direct cost as its cost with idle on a day the shared-idle answer left it out, so idle never goes negative", () => {
    const period = combineDays([
      dayUsage('2026-12-01', {
        openCostDirect: { 'app-a-dev/app-a': 10 },
        openCostWithIdle: { 'app-b-dev/app-b': 1 },
      }),
      dayUsage('2026-12-02', {
        openCostDirect: { 'app-a-dev/app-a': 10 },
        openCostWithIdle: { 'app-a-dev/app-a': 12 },
      }),
    ]);

    expect(period.openCostDirect['app-a-dev/app-a']).toBe(20);
    expect(period.openCostWithIdle['app-a-dev/app-a']).toBe(22);
    expect(period.openCostWithIdle['app-b-dev/app-b']).toBe(1);
  });

  it('counts a day for the cluster only when OpenCost answered both without and with shared idle', () => {
    const period = combineDays([
      dayUsage('2026-12-01', {
        openCostDirect: { 'app-a-dev/app-a': 5 },
        openCostWithIdle: {},
      }),
    ]);

    expect(period).toMatchObject({
      clusterDays: 0,
      openCostDirect: {},
      openCostWithIdle: {},
    });
  });

  it('counts a day for the database and the files only when Thanos had a size for it', () => {
    const period = combineDays([
      dayUsage('2026-12-01', {
        databaseMeasured: true,
        databaseByteHours: { 'app-a_dev': 4 },
        volumesMeasured: false,
        volumeByteHours: { 'app-a-dev': 9 },
      }),
      dayUsage('2026-12-02', {
        databaseMeasured: false,
        databaseByteHours: {},
        volumesMeasured: true,
        volumeByteHours: { 'app-a-dev': 6 },
      }),
    ]);

    expect(period).toMatchObject({
      clusterDays: 2,
      databaseDays: 1,
      filesDays: 1,
      databaseByteHours: { 'app-a_dev': 4 },
      volumeByteHours: { 'app-a-dev': 6 },
    });
  });

  it('numbers the load hours densely over the measured days, in day order, with no gap for a day left out', () => {
    const load = (hour: number, sessions: number) => ({
      datname: 'app-a_dev',
      hour,
      sessions,
    });
    const period = combineDays([
      dayUsage('2026-12-03', {
        databaseMeasured: true,
        databaseLoad: [load(5, 2)],
      }),
      dayUsage('2026-12-02', {
        databaseMeasured: false,
        databaseLoad: [load(7, 9)],
      }),
      dayUsage('2026-12-01', {
        databaseMeasured: true,
        databaseLoad: [load(5, 1)],
      }),
    ]);

    expect(period.databaseLoad).toEqual([load(5, 1), load(29, 2)]);
  });

  it('counts no day when no day has OpenCost data, even with database and volume series', () => {
    const period = combineDays([
      dayUsage('2026-12-01', {
        openCostDirect: {},
        openCostWithIdle: {},
        databaseMeasured: true,
        databaseLoad: [{ datname: 'app-a_dev', hour: 3, sessions: 1 }],
        volumesMeasured: true,
        volumeByteHours: { 'app-a-dev': 5 },
      }),
    ]);

    expect(period).toMatchObject({
      clusterDays: 0,
      databaseDays: 0,
      filesDays: 0,
      databaseLoad: [],
      databaseByteHours: {},
      volumeByteHours: {},
    });
  });
});

describe('namespaceTotals', () => {
  it('adds the namespace/app keys by namespace, keeps the unallocated share, and drops OpenCost buckets', () => {
    expect(
      namespaceTotals({
        'app-a-dev/app-a': 10,
        'app-a-dev/__unallocated__': 1,
        'app-b-dev/app-b': 30,
        __idle__: 3,
        __unmounted__: 2,
      }),
    ).toEqual({ 'app-a-dev': 11, 'app-b-dev': 30 });
  });
});

describe('parseDayUsage', () => {
  const stored = dayUsage('2026-12-01', {
    databaseLoad: [{ datname: 'app-a_dev', hour: 23, sessions: 0.5 }],
    databaseMeasured: true,
  });

  it('reads a stored day back as it was saved', () => {
    expect(parseDayUsage('2026-12-01', JSON.stringify(stored))).toEqual(stored);
  });

  it('refuses a stored day whose own day is not the day of its row', () => {
    expect(parseDayUsage('2026-12-02', JSON.stringify(stored))).toBeUndefined();
  });

  it.each([
    ['text that is not JSON', 'not json'],
    ['a value that is not an object', 'null'],
    [
      'a cost that is not a number',
      { openCostDirect: { 'app-a-dev/app-a': '1' } },
    ],
    [
      'a load hour outside the day',
      { databaseLoad: [{ datname: 'x', hour: 24, sessions: 1 }] },
    ],
    ['a flag that is not a boolean', { databaseMeasured: 'yes' }],
    ['a missing series', { volumeByteHours: null }],
  ])('refuses %s', (_label, change) => {
    const body =
      typeof change === 'string'
        ? change
        : JSON.stringify({ ...stored, ...change });

    expect(parseDayUsage('2026-12-01', body)).toBeUndefined();
  });
});

describe('daysBetween', () => {
  it('lists the days from the first up to, not including, the end, across a month boundary', () => {
    expect(daysBetween('2026-11-29', '2026-12-02')).toEqual([
      '2026-11-29',
      '2026-11-30',
      '2026-12-01',
    ]);
    expect(daysBetween('2026-12-01', '2026-12-01')).toEqual([]);
  });
});
