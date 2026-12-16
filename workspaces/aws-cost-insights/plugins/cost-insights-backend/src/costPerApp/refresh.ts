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

import { LoggerService } from '@backstage/backend-plugin-api';
import { DayUsage, daysBetween, isMeasured, utcDay } from './usageDays';
import { UsageStore } from './usageStore';

/** Thanos keeps 30 days; the job reaches back a little less, so a day it asks for is still there. */
export const REFRESH_DAYS = 28;
/** A closed day waits this long before it is read, so its last scrapes have arrived. */
export const SETTLE_MS = 60 * 60 * 1000;

export type RefreshResult = {
  stored: string[];
  /** Days OpenCost had no data for; they are asked again on the next run. */
  empty: string[];
  /** The day that failed, which ends the run; later days wait for the next run. */
  failed?: string;
  /** True when the scheduler cancelled the run, as after its timeout; later days wait for the next run. */
  aborted?: boolean;
};

/**
 * Stores every settled day of the last REFRESH_DAYS that is not stored yet,
 * oldest first, one at a time. A day with no OpenCost data is not stored,
 * so it is never taken for a day that cost nothing.
 */
export async function refreshUsageDays(options: {
  store: UsageStore;
  fetchDay: (day: string) => Promise<DayUsage>;
  now: number;
  logger: LoggerService;
  signal?: AbortSignal;
}): Promise<RefreshResult> {
  const { store, fetchDay, now, logger, signal } = options;
  // The first day that has not settled; every day before it can be read.
  const settledEnd = utcDay(now - SETTLE_MS);
  const first = utcDay(
    Date.parse(`${settledEnd}T00:00:00Z`) - REFRESH_DAYS * 86_400_000,
  );
  const stored = new Set(
    (await store.getDays(first, settledEnd)).map(usage => usage.day),
  );
  const result: RefreshResult = { stored: [], empty: [] };

  for (const day of daysBetween(first, settledEnd)) {
    // A run the scheduler gave up on must not keep writing next to its retry.
    if (signal?.aborted) {
      result.aborted = true;
      return result;
    }
    if (stored.has(day)) {
      continue;
    }
    let usage: DayUsage;
    try {
      usage = await fetchDay(day);
    } catch (error) {
      logger.warn(
        `cost per app: could not read ${day}; trying again on the next run`,
        {
          error: error instanceof Error ? error.message : String(error),
        },
      );
      result.failed = day;
      return result;
    }
    if (signal?.aborted) {
      result.aborted = true;
      return result;
    }
    if (!isMeasured(usage)) {
      result.empty.push(day);
      continue;
    }
    await store.saveDay(usage);
    result.stored.push(day);
  }
  return result;
}
