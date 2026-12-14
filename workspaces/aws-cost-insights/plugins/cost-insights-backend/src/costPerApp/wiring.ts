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
import { AwsCredentialsManager } from '@backstage/integration-aws-node';
import { AWS_SDK_CUSTOM_USER_AGENT } from '@aws/aws-core-plugin-for-backstage-common';
import { CostInsightsAwsConfig } from '../config';
import { CostPerAppSource } from './router';
import { createCostPerAppSource } from './sources';

/**
 * The per-app source. It calls Cost Explorer with the same credentials as the
 * rest of the plugin; the account whose bill it splits is
 * costExplorer.linkedAccountId, read by the source from the per-app config.
 */
export async function createCostPerAppSourceFromConfig(
  config: CostInsightsAwsConfig,
  credentialsManager: AwsCredentialsManager,
): Promise<CostPerAppSource> {
  const { region, accountId, costMetric } = config.costExplorer;

  const credentialProvider = accountId
    ? (await credentialsManager.getCredentialProvider({ accountId }))
        .sdkCredentialProvider
    : (await credentialsManager.getCredentialProvider()).sdkCredentialProvider;

  const costExplorer = new CostExplorerClient({
    region,
    customUserAgent: AWS_SDK_CUSTOM_USER_AGENT,
    credentialDefaultProvider: () => credentialProvider,
  });

  return createCostPerAppSource({
    config: config.costPerApp,
    costMetric,
    costExplorer,
  });
}
