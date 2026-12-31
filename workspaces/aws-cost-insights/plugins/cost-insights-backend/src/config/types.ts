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

export type CostInsightsAwsConfig = {
  cache: CostInsightsAwsConfigCache;
  entityGroups: CostInsightsAwsConfigEntityGroup[];
  costExplorer: CostInsightsAwsConfigCostExplorer;
  costPerApp: CostInsightsAwsConfigCostPerApp;
};

/** What happens to the database server's unused capacity. */
export type DatabaseIdleRule = 'share' | 'platform';

export type CostInsightsAwsConfigCostPerApp = {
  /** The catalog entity that is an app. Its name is the app's name. */
  appEntity: { kind: string; namespace: string };
  opencostBaseUrl: string | undefined;
  opencostLabelKey: string;
  platformNamespaces: string[];
  thanosBaseUrl: string | undefined;
  environments: string[];
  /** How an app's namespaces are named, with {app} and {environment}. */
  namespaceTemplate: string;
  /** How an app's databases are named, with {app} and {environment}. */
  databaseTemplate: string;
  /** The storage class of the apps' volumes. Unset leaves the files line unmeasured. */
  volumeStorageClass: string | undefined;
  databaseVcpus: number | undefined;
  databaseIdle: DatabaseIdleRule;
  /** Label matchers that name one server's database metrics, such as job="...". Empty for every server. */
  databaseMetricSelector: string;
  sharedServices: string[];
  /** The linked account whose bill is split among apps. Unset reads the whole bill the credentials can see. */
  linkedAccountId: string | undefined;
};

export type CostInsightsAwsConfigCache = {
  enable: boolean;
  defaultTtl: number;
  readTimeout: number;
};

export type CostInsightsAwsConfigEntityGroup = {
  kind: string;
  groups: CostInsightsAwsConfigGroup[];
};

export type CostInsightsAwsConfigGroup = {
  name: string;
  key: string;
  type: string;
};

export enum CostInsightsAwsConfigCostExplorerMetricEnum {
  AmortizedCost = 'AmortizedCost',
  BlendedCost = 'BlendedCost',
  NetAmortizedCost = 'NetAmortizedCost',
  NetUnblendedCost = 'NetUnblendedCost',
  NormalizedUsageAmount = 'NormalizedUsageAmount',
  UnblendedCost = 'UnblendedCost',
}

export type CostInsightsAwsConfigCostExplorer = {
  accountId: string | undefined;
  region: string | undefined;
  costMetric:
    | CostInsightsAwsConfigCostExplorerMetricEnum
    | CostInsightsAwsConfigCostExplorerMetricEnum.UnblendedCost;
};
