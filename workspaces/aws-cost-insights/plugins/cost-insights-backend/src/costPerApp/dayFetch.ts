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
import { DEFAULT_DATABASE_TEMPLATE } from '../config';
import { CostInsightsAwsConfigCostPerApp } from '../config/types';
import { DATABASE_LOAD, databaseLoadQuery } from './databaseLoad';
import {
  databaseSizeQuery,
  dayWindow,
  getJson,
  JsonGetter,
  openCostTotals,
  requireUrl,
  thanosInstant,
  thanosRange,
  ThanosSample,
  volumeBytesQuery,
} from './sources';
import { DayUsage, HOURS_PER_DAY } from './usageDays';

function sumBy(
  samples: readonly ThanosSample[],
  label: string,
): Record<string, number> {
  const totals: Record<string, number> = Object.create(null);
  for (const sample of samples) {
    if (!Number.isFinite(sample.value)) {
      continue;
    }
    const key = sample.labels[label] ?? '';
    totals[key] = (totals[key] ?? 0) + sample.value;
  }
  return totals;
}

/**
 * Stands for an unset storage class in the source key. It is the class that
 * stored days were read with while the setting had a default, so an install
 * that never set it keeps its history.
 */
const UNSET_STORAGE_CLASS = 'efs-apps';

/**
 * Names the settings that shape a stored day. A day read under other settings
 * is not mixed into a report; it is read again while Thanos still has it.
 */
export function usageSourceKey(
  config: CostInsightsAwsConfigCostPerApp,
): string {
  return createHash('sha256')
    .update(
      JSON.stringify([
        config.opencostBaseUrl,
        config.thanosBaseUrl,
        config.opencostLabelKey,
        config.environments,
        config.databaseMetricSelector,
        config.volumeStorageClass ?? UNSET_STORAGE_CLASS,
        // A day stores only the sizes the template matches. The default one is
        // left out, so the days stored before the setting keep their key.
        ...(config.databaseTemplate === DEFAULT_DATABASE_TEMPLATE
          ? []
          : [config.databaseTemplate]),
      ]),
    )
    .digest('hex');
}

/**
 * Reads one closed UTC day from OpenCost and Thanos. The calls run one after
 * another: a day is small, and parallel month-sized reads are what made
 * Thanos run out of memory.
 */
export async function fetchDayUsage(
  config: CostInsightsAwsConfigCostPerApp,
  day: string,
  getter: JsonGetter = getJson,
): Promise<DayUsage> {
  const window = dayWindow(day);
  const openCostUrl = requireUrl(config.opencostBaseUrl, 'opencost');
  const thanosUrl = requireUrl(config.thanosBaseUrl, 'thanos');
  const appAggregate = `namespace,label:${config.opencostLabelKey}`;
  const { hourSeconds, datnameLabel } = DATABASE_LOAD;
  // One point per hour of the day, whichever way Thanos treats the left edge.
  const dayRange = `${HOURS_PER_DAY * hourSeconds - 1}s`;
  const serverSelector = config.databaseMetricSelector;

  const openCostDirect = await openCostTotals(
    getter,
    openCostUrl,
    window,
    appAggregate,
    false,
  );
  const openCostWithIdle = await openCostTotals(
    getter,
    openCostUrl,
    window,
    appAggregate,
    true,
  );
  const sizes = await thanosInstant(
    getter,
    thanosUrl,
    databaseSizeQuery(
      config.environments,
      config.databaseTemplate,
      serverSelector,
      dayRange,
    ),
    window.endEpochSeconds,
  );
  const load = await thanosRange(
    getter,
    thanosUrl,
    databaseLoadQuery(serverSelector),
    window.startEpochSeconds + hourSeconds,
    window.endEpochSeconds,
    hourSeconds,
  );
  const volumes = config.volumeStorageClass
    ? await thanosInstant(
        getter,
        thanosUrl,
        volumeBytesQuery(config.volumeStorageClass, dayRange),
        window.endEpochSeconds,
      )
    : [];

  const databaseByteHours = sumBy(sizes, 'datname');
  const volumeByteHours = sumBy(volumes, 'namespace');

  return {
    day,
    openCostDirect,
    openCostWithIdle,
    databaseByteHours,
    // The point at each hour's end covers the hour before it.
    databaseLoad: load.flatMap(series =>
      series.points
        .filter(([, sessions]) => Number.isFinite(sessions))
        .map(([timestamp, sessions]) => ({
          datname: series.labels[datnameLabel] ?? '',
          hour:
            Math.round((timestamp - window.startEpochSeconds) / hourSeconds) -
            1,
          sessions,
        })),
    ),
    volumeByteHours,
    databaseMeasured: Object.keys(databaseByteHours).length > 0,
    volumesMeasured: Object.keys(volumeByteHours).length > 0,
  };
}
