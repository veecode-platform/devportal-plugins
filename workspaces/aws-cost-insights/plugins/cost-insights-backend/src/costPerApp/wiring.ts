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
import {
  CacheService,
  DatabaseService,
  LoggerService,
  SchedulerService,
} from '@backstage/backend-plugin-api';
import { AwsCredentialsManager } from '@backstage/integration-aws-node';
import { AWS_SDK_CUSTOM_USER_AGENT } from '@aws/aws-core-plugin-for-backstage-common';
import { CostInsightsAwsConfig } from '../config';
import { CostPerAppSource } from './router';
import { fetchDayUsage, usageSourceKey } from './dayFetch';
import { missingSettings } from './missingSettings';
import { refreshUsageDays } from './refresh';
import { createCostPerAppSource } from './sources';
import { EMPTY_USAGE_STORE, KnexUsageStore, UsageStore } from './usageStore';

export type CostPerAppServices = {
  database: DatabaseService;
  scheduler: SchedulerService;
  logger: LoggerService;
  cache: CacheService;
};

/**
 * With OpenCost and Thanos configured, the plugin keeps one row per closed day
 * in its database and a task fills in the missing days every hour. Without
 * them, nothing is stored and every cluster line is unmeasured.
 */
async function usageStoreFor(
  config: CostInsightsAwsConfig['costPerApp'],
  { database, scheduler, logger }: CostPerAppServices,
): Promise<UsageStore> {
  // With neither address, the cluster side of the cost per app is not in use.
  if (config.opencostBaseUrl || config.thanosBaseUrl) {
    for (const { setting, lines } of missingSettings(config)) {
      logger.warn(
        `cost per app: ${setting} is not set. Lines that need it: ${lines.join(
          ', ',
        )}`,
      );
    }
  }
  if (!config.opencostBaseUrl || !config.thanosBaseUrl) {
    return EMPTY_USAGE_STORE;
  }
  const store = await KnexUsageStore.create(database, usageSourceKey(config));
  await scheduler.scheduleTask({
    id: 'cost-per-app-usage-days',
    frequency: { hours: 1 },
    timeout: { minutes: 30 },
    initialDelay: { minutes: 1 },
    fn: async signal => {
      // An error thrown here would be shown by the scheduler's task status to
      // any signed-in user, and a database error can carry a stored day; it
      // goes to the log instead, and the next run tries again.
      try {
        const result = await refreshUsageDays({
          store,
          fetchDay: day => fetchDayUsage(config, day),
          now: Date.now(),
          logger,
          signal,
        });
        logger.info('cost per app: usage days refreshed', {
          stored: result.stored.join(',') || 'none',
          empty: result.empty.join(',') || 'none',
          failed: result.failed ?? 'none',
          aborted: result.aborted ? 'yes' : 'no',
        });
      } catch (error) {
        logger.error('cost per app: usage refresh failed', {
          error: error instanceof Error ? error.message : String(error),
        });
      }
    },
  });
  return store;
}

/**
 * The per-app source. It calls Cost Explorer with the same credentials as the
 * rest of the plugin; the account whose bill it splits is
 * costExplorer.linkedAccountId, read by the source from the per-app config.
 */
export async function createCostPerAppSourceFromConfig(
  config: CostInsightsAwsConfig,
  credentialsManager: AwsCredentialsManager,
  services: CostPerAppServices,
): Promise<CostPerAppSource> {
  const { region, accountId, costMetric } = config.costExplorer;

  const { sdkCredentialProvider } =
    await credentialsManager.getCredentialProvider(
      accountId ? { accountId } : undefined,
    );

  const costExplorer = new CostExplorerClient({
    region,
    customUserAgent: AWS_SDK_CUSTOM_USER_AGENT,
    credentialDefaultProvider: () => sdkCredentialProvider,
  });

  return createCostPerAppSource(
    {
      config: config.costPerApp,
      costMetric,
      costExplorer,
      billCache: config.cache.enable
        ? {
            cache: services.cache,
            ttlMs: config.cache.defaultTtl,
            readTimeoutMs: config.cache.readTimeout,
            account: accountId ?? 'default',
          }
        : undefined,
    },
    await usageStoreFor(config.costPerApp, services),
  );
}
