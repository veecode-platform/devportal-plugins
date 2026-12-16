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

import { DatabaseService } from '@backstage/backend-plugin-api';
import { TestDatabases } from '@backstage/backend-test-utils';
import { dayUsage } from './fixtures';
import { DAY_USAGE_VERSION } from './usageDays';
import { KnexUsageStore } from './usageStore';

const databases = TestDatabases.create({ ids: ['SQLITE_3'] });
const SOURCE = 'source-of-this-install';

async function storeOn(source = SOURCE) {
  const knex = await databases.init('SQLITE_3');
  const database = {
    getClient: async () => knex,
  } as unknown as DatabaseService;
  const store = await KnexUsageStore.create(database, source);
  return { knex, store };
}

describe('KnexUsageStore', () => {
  it('creates its table when it is created, and reads back a saved day unchanged', async () => {
    const { knex, store } = await storeOn();
    const day = dayUsage('2026-11-30', {
      openCostDirect: { 'app-a-dev/app-a': 2.5, 'observability/thanos': 1 },
      databaseByteHours: { 'app-a_dev': 4e9 },
      databaseLoad: [{ datname: 'app-a_dev', hour: 0, sessions: 0.25 }],
      databaseMeasured: true,
    });

    await store.saveDay(day);

    expect(await knex.schema.hasTable('cost_per_app_days')).toBe(true);
    expect(await store.getDays('2026-11-30', '2026-12-01')).toEqual([day]);
  });

  it('leaves the schema alone when the database service skips migrations', async () => {
    const knex = await databases.init('SQLITE_3');

    await KnexUsageStore.create(
      {
        getClient: async () => knex,
        migrations: { skip: true },
      } as unknown as DatabaseService,
      SOURCE,
    );

    expect(await knex.schema.hasTable('cost_per_app_days')).toBe(false);
  });

  it('returns the days from the first up to, not including, the end, oldest first', async () => {
    const { store } = await storeOn();
    await store.saveDay(dayUsage('2026-12-01'));
    await store.saveDay(dayUsage('2026-11-30'));
    await store.saveDay(dayUsage('2026-11-29'));

    const days = await store.getDays('2026-11-29', '2026-12-01');

    expect(days.map(day => day.day)).toEqual(['2026-11-29', '2026-11-30']);
  });

  it('replaces a day saved again, keeping one row for it', async () => {
    const { knex, store } = await storeOn();
    await store.saveDay(
      dayUsage('2026-11-30', { openCostDirect: { 'app-a-dev/app-a': 1 } }),
    );
    await store.saveDay(
      dayUsage('2026-11-30', { openCostDirect: { 'app-a-dev/app-a': 9 } }),
    );

    const days = await store.getDays('2026-11-30', '2026-12-01');
    const [{ count }] = await knex('cost_per_app_days').count({ count: '*' });

    expect(days).toEqual([
      dayUsage('2026-11-30', { openCostDirect: { 'app-a-dev/app-a': 9 } }),
    ]);
    expect(Number(count)).toBe(1);
  });

  it('reads only the days stored at the current version', async () => {
    const { knex, store } = await storeOn();
    const usage = (day: string) => JSON.stringify(dayUsage(day));
    await knex('cost_per_app_days').insert([
      {
        day: '2026-11-29',
        version: DAY_USAGE_VERSION - 1,
        source: SOURCE,
        usage: usage('2026-11-29'),
      },
      {
        day: '2026-11-30',
        version: DAY_USAGE_VERSION,
        source: SOURCE,
        usage: usage('2026-11-30'),
      },
    ]);

    const days = await store.getDays('2026-11-29', '2026-12-01');

    expect(days.map(day => day.day)).toEqual(['2026-11-30']);
  });

  it('skips a current-version row whose stored usage is not a day', async () => {
    const { knex, store } = await storeOn();
    await knex('cost_per_app_days').insert([
      {
        day: '2026-11-29',
        version: DAY_USAGE_VERSION,
        source: SOURCE,
        usage: 'not json',
      },
      {
        day: '2026-11-30',
        version: DAY_USAGE_VERSION,
        source: SOURCE,
        usage: JSON.stringify(dayUsage('2026-11-30')),
      },
    ]);

    const days = await store.getDays('2026-11-29', '2026-12-01');

    expect(days.map(day => day.day)).toEqual(['2026-11-30']);
  });

  it('neither reads nor overwrites a day another source stored for the same day', async () => {
    const { knex, store } = await storeOn();
    const otherSource = await KnexUsageStore.create(
      { getClient: async () => knex } as unknown as DatabaseService,
      'source-of-another-install',
    );
    const mine = dayUsage('2026-11-30', {
      openCostDirect: { 'app-a-dev/app-a': 1 },
    });
    const theirs = dayUsage('2026-11-30', {
      openCostDirect: { 'app-a-dev/app-a': 7 },
    });

    await otherSource.saveDay(theirs);
    await store.saveDay(mine);

    expect(await store.getDays('2026-11-30', '2026-12-01')).toEqual([mine]);
    expect(await otherSource.getDays('2026-11-30', '2026-12-01')).toEqual([
      theirs,
    ]);
    const [{ count }] = await knex('cost_per_app_days').count({ count: '*' });
    expect(Number(count)).toBe(2);
  });
});
