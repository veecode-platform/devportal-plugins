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

import { CostInsightsAwsConfigCostPerApp } from '../config/types';

export type MeasuredLine = 'cluster' | 'database' | 'files';

/** A setting with no value, and the lines that have no measurement without it. */
export type MissingSetting = { setting: string; lines: MeasuredLine[] };

export function missingSettings(
  config: CostInsightsAwsConfigCostPerApp,
): MissingSetting[] {
  const missing: MissingSetting[] = [];
  // A day is stored only when both sources can be read, so each address is
  // needed by every line.
  if (!config.opencostBaseUrl) {
    missing.push({
      setting: 'aws.costInsights.opencost.baseUrl',
      lines: ['cluster', 'database', 'files'],
    });
  }
  if (!config.thanosBaseUrl) {
    missing.push({
      setting: 'aws.costInsights.thanos.baseUrl',
      lines: ['cluster', 'database', 'files'],
    });
  }
  if (config.databaseVcpus === undefined) {
    missing.push({
      setting: 'aws.costInsights.usage.databaseVcpus',
      lines: ['database'],
    });
  }
  if (!config.volumeStorageClass) {
    missing.push({
      setting: 'aws.costInsights.usage.volumeStorageClass',
      lines: ['files'],
    });
  }
  return missing;
}
