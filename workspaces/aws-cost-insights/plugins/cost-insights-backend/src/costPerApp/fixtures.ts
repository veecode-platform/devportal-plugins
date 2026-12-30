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

import { CacheService } from '@backstage/backend-plugin-api';
import { CostInsightsAwsConfigCostPerApp } from '../config/types';
import { toMicros } from './allocate';
import { CostInputs } from './costPerApp';
import { DayUsage } from './usageDays';
import { UsageStore } from './usageStore';

export const usd = toMicros;

/** The cost per app config the tests share; a test overrides only what it reads. */
export function costPerAppConfig(
  overrides: Partial<CostInsightsAwsConfigCostPerApp> = {},
): CostInsightsAwsConfigCostPerApp {
  return {
    appEntity: { kind: 'System', namespace: 'default' },
    opencostBaseUrl: 'http://opencost.example',
    opencostLabelKey: 'app.kubernetes.io/part-of',
    platformNamespaces: ['kong', 'keda', 'observability', 'kube-system'],
    thanosBaseUrl: 'http://thanos.example',
    environments: ['dev'],
    namespaceTemplate: '{app}-{environment}',
    databaseTemplate: '{app}_{environment}',
    volumeStorageClass: 'efs-apps',
    databaseVcpus: 2,
    databaseIdle: 'platform',
    databaseMetricSelector: '',
    sharedServices: ['Amazon Elastic Load Balancing'],
    linkedAccountId: undefined,
    ...overrides,
  };
}

/**
 * One closed day that OpenCost measured: app-a cost 1 dollar that day. Each
 * test overrides the series it reads.
 */
export function dayUsage(
  day: string,
  overrides: Partial<DayUsage> = {},
): DayUsage {
  return {
    day,
    openCostDirect: { 'app-a-dev/app-a': 1 },
    openCostWithIdle: { 'app-a-dev/app-a': 1 },
    databaseByteHours: {},
    databaseLoad: [],
    volumeByteHours: {},
    databaseMeasured: false,
    volumesMeasured: false,
    ...overrides,
  };
}

/** A store in memory: getDays answers in day order, saveDay replaces the day it names. */
export function memoryUsageStore(
  initial: readonly DayUsage[] = [],
): UsageStore & { saved(): DayUsage[] } {
  const days = new Map(initial.map(usage => [usage.day, usage]));
  const inDayOrder = (usages: Iterable<DayUsage>) =>
    [...usages].sort((a, b) => a.day.localeCompare(b.day));
  return {
    getDays: async (from, toExclusive) =>
      inDayOrder(days.values()).filter(
        usage => usage.day >= from && usage.day < toExclusive,
      ),
    saveDay: async usage => {
      days.set(usage.day, usage);
    },
    saved: () => inDayOrder(days.values()),
  };
}

/**
 * Hand-computed month for two apps on a two-vCPU server that is saturated
 * every hour: app-a averages 0.5 active sessions and app-b 1.5, so they use a
 * quarter and three quarters of the instance cost. app-a: cluster 10, idle 4,
 * platform 2, database 7 (server 5, data 2), files 0.5, shared 1.5, total 25.
 * app-b: 30, 12, 6, 17 (server 15, data 2), 1.5, 4.5, total 71. Bill 100, so
 * not assigned is 4.
 */
export function fixtureInputs(overrides: Partial<CostInputs> = {}): CostInputs {
  return {
    billTotal: usd(100),
    cluster: {
      machines: usd(50),
      controlPlane: usd(10),
      usage: {
        apps: 0.4,
        platform: 0.1,
        other: 0,
        idle: 0.5,
        platformNamespaces: [{ namespace: 'observability', share: 0.1 }],
      },
    },
    clusterAvailable: true,
    clusterDirect: { 'app-a': usd(10), 'app-b': usd(30) },
    clusterWithIdle: { 'app-a': usd(14), 'app-b': usd(42) },
    platformServices: usd(8),
    database: {
      instance: usd(20),
      storage: usd(4),
      server: {
        vcpus: 2,
        usedByApp: { 'app-a': usd(5), 'app-b': usd(15) },
        avgActiveSessions: { 'app-a': 0.5, 'app-b': 1.5 },
        usedByOther: usd(0),
        unused: usd(0),
      },
      sizeBytes: { 'app-a': 1_000_000_000, 'app-b': 1_000_000_000 },
      idleRule: 'platform',
    },
    files: {
      available: true,
      total: usd(2),
      weights: { 'app-a': 1, 'app-b': 3 },
    },
    sharedAws: usd(6),
    coverage: {
      periodDays: 30,
      clusterDays: 30,
      databaseDays: 30,
      databaseLoadHours: 30 * 24,
      filesDays: 30,
    },
    ...overrides,
  };
}

/**
 * A CacheService that keeps its values as JSON, as the real cache does, so a
 * value read back is a copy of the value written.
 */
export function memoryCache(entries = new Map<string, string>()): CacheService {
  const cache: CacheService = {
    get: async key => {
      const stored = entries.get(key);
      return stored === undefined ? undefined : JSON.parse(stored);
    },
    set: async (key, value) => {
      entries.set(key, JSON.stringify(value));
    },
    delete: async key => {
      entries.delete(key);
    },
    withOptions: () => cache,
  };
  return cache;
}
