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

import path from 'path';
import { DatabaseService } from '@backstage/backend-plugin-api';
import { DAY_USAGE_VERSION, DayUsage, parseDayUsage } from './usageDays';

type Knex = Awaited<ReturnType<DatabaseService['getClient']>>;

const TABLE = 'cost_per_app_days';

export type UsageStore = {
  /** The days from `from` up to, not including, `toExclusive`, read with the current version and settings. */
  getDays(from: string, toExclusive: string): Promise<DayUsage[]>;
  /** Writes a day, replacing what was stored for it. */
  saveDay(usage: DayUsage): Promise<void>;
};

type Row = { day: string; usage: string };

/** For an install without the cluster sources: nothing is stored, so every cluster line is unmeasured. */
export const EMPTY_USAGE_STORE: UsageStore = {
  getDays: async () => [],
  saveDay: async () => {},
};

export class KnexUsageStore implements UsageStore {
  private constructor(
    private readonly db: Knex,
    private readonly source: string,
  ) {}

  /** `source` names the settings the days are read with, from usageSourceKey. */
  static async create(
    database: DatabaseService,
    source: string,
  ): Promise<KnexUsageStore> {
    const db = await database.getClient();
    if (!database.migrations?.skip) {
      await db.migrate.latest({
        // resolvePackagePath looks the package up by name, and the dynamic
        // export renames it, so the migrations are located relative to this file.
        // eslint-disable-next-line no-restricted-syntax
        directory: path.resolve(__dirname, '..', '..', 'migrations'),
      });
    }
    return new KnexUsageStore(db, source);
  }

  async getDays(from: string, toExclusive: string): Promise<DayUsage[]> {
    const rows: Row[] = await this.db(TABLE)
      .select('day', 'usage')
      .where('day', '>=', from)
      .andWhere('day', '<', toExclusive)
      .andWhere('version', DAY_USAGE_VERSION)
      .andWhere('source', this.source)
      .orderBy('day');
    return rows.flatMap(row => parseDayUsage(row.day, row.usage) ?? []);
  }

  async saveDay(usage: DayUsage): Promise<void> {
    await this.db(TABLE)
      .insert({
        day: usage.day,
        version: DAY_USAGE_VERSION,
        source: this.source,
        usage: JSON.stringify(usage),
        computed_at: this.db.fn.now(),
      })
      .onConflict(['day', 'version', 'source'])
      .merge();
  }
}
