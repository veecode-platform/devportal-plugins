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

import { Config } from '@backstage/config';
import {
  CostInsightsAwsConfig,
  CostInsightsAwsConfigCache,
  CostInsightsAwsConfigCostExplorer,
  CostInsightsAwsConfigCostPerApp,
  CostInsightsAwsConfigEntityGroup,
  CostInsightsAwsConfigCostExplorerMetricEnum,
  DatabaseIdleRule,
} from './types';

export function readCostInsightsAwsConfig(
  config: Config,
): CostInsightsAwsConfig {
  const root = config.getOptionalConfig('aws.costInsights');
  return {
    costExplorer: readCostInsightsAwsConfigCostExplorer(root),
    entityGroups: readCostInsightsAwsConfigEntityGroups(root),
    cache: readCostInsightsAwsConfigCache(root),
    costPerApp: readCostInsightsAwsConfigCostPerApp(root),
  };
}

// Every cluster has this namespace; the others of a platform come from the config.
const DEFAULT_PLATFORM_NAMESPACES = ['kube-system'];
export const DEFAULT_DATABASE_TEMPLATE = '{app}_{environment}';
// Service names of the AWS bill, the same for every account.
const DEFAULT_SHARED_SERVICES = [
  'Amazon Elastic Container Service for Kubernetes',
  'Amazon Elastic Load Balancing',
  'Amazon CloudFront',
  'Amazon Cognito',
  'AmazonCloudWatch',
];

function readDatabaseVcpus(value: number | undefined): number | undefined {
  if (value !== undefined && (!Number.isFinite(value) || value <= 0)) {
    throw new Error(
      'Invalid config value for aws.costInsights.usage.databaseVcpus. Accepted value: a number above 0',
    );
  }
  return value;
}

function readDatabaseIdle(value: string | undefined): DatabaseIdleRule {
  const rule = value ?? 'platform';
  if (rule !== 'share' && rule !== 'platform') {
    throw new Error(
      'Invalid config value for aws.costInsights.usage.databaseIdle. Accepted values are: share, platform',
    );
  }
  return rule;
}

// The names below go into PromQL strings and regexes as they are.
function readNameTemplate(
  key: 'namespaceTemplate' | 'databaseTemplate',
  template: string,
): string {
  const text = template.replace('{app}', '').replace('{environment}', '');
  if (
    !template.includes('{app}') ||
    !template.includes('{environment}') ||
    !/^[a-zA-Z0-9_-]*$/.test(text)
  ) {
    throw new Error(
      `Invalid config value for aws.costInsights.usage.${key}. Accepted value: {app} and {environment}, once each, with letters, digits, - and _ around them`,
    );
  }
  return template;
}

/**
 * True when a name of the template reads two ways, as app-qa-dev does with the
 * environments dev and qa-dev.
 */
function isAmbiguous(template: string, environments: string[]): boolean {
  const between = template.slice(
    template.indexOf('}') + 1,
    template.lastIndexOf('{'),
  );
  const appFirst =
    template.indexOf('{app}') < template.indexOf('{environment}');
  return environments.some(environment =>
    environments.some(
      other =>
        other !== environment &&
        (appFirst
          ? environment.endsWith(`${between}${other}`)
          : environment.startsWith(`${other}${between}`)),
    ),
  );
}

function readEnvironments(
  environments: string[],
  templates: string[],
): string[] {
  if (
    templates.some(template => isAmbiguous(template, environments)) ||
    !environments.every(name => /^[a-z0-9]([a-z0-9-]*[a-z0-9])?$/.test(name))
  ) {
    throw new Error(
      `Invalid config value for aws.costInsights.usage.environments. Accepted value: lowercase names of letters, digits and -, none that reads as another one next to an app in ${templates.join(
        ' or ',
      )}`,
    );
  }
  return environments;
}

function readStorageClass(name: string | undefined): string | undefined {
  if (name !== undefined && !/^[a-z0-9]([a-z0-9.-]*[a-z0-9])?$/.test(name)) {
    throw new Error(
      'Invalid config value for aws.costInsights.usage.volumeStorageClass. Accepted value: a Kubernetes storage class name',
    );
  }
  return name;
}

// A value escapes only a backslash or a quote; PromQL refuses \. and the like.
const MATCHER =
  '[a-zA-Z_][a-zA-Z0-9_]*\\s*(=|!=|=~|!~)\\s*"([^"\\\\]|\\\\[\\\\"])*"';
const LABEL_MATCHER_LIST = new RegExp(`^${MATCHER}(\\s*,\\s*${MATCHER})*$`);

function readDatabaseMetricSelector(value: string | undefined): string {
  const selector = (value ?? '').trim();
  if (selector !== '' && !LABEL_MATCHER_LIST.test(selector)) {
    throw new Error(
      'Invalid config value for aws.costInsights.usage.databaseMetricSelector. Accepted value: label matchers such as job="name"',
    );
  }
  return selector;
}

function readLinkedAccountId(value: string | undefined): string | undefined {
  if (value !== undefined && !/^\d{12}$/.test(value)) {
    throw new Error(
      'Invalid config value for aws.costInsights.costExplorer.linkedAccountId. Accepted value: a 12-digit AWS account id, quoted',
    );
  }
  return value;
}

function readCostInsightsAwsConfigCostPerApp(
  config: Config | undefined,
): CostInsightsAwsConfigCostPerApp {
  const opencost = config?.getOptionalConfig('opencost');
  const thanos = config?.getOptionalConfig('thanos');
  const usage = config?.getOptionalConfig('usage');
  const costExplorer = config?.getOptionalConfig('costExplorer');
  const appEntity = config?.getOptionalConfig('appEntity');

  const namespaceTemplate = readNameTemplate(
    'namespaceTemplate',
    usage?.getOptionalString('namespaceTemplate') ?? '{app}-{environment}',
  );
  const databaseTemplate = readNameTemplate(
    'databaseTemplate',
    usage?.getOptionalString('databaseTemplate') ?? DEFAULT_DATABASE_TEMPLATE,
  );

  return {
    appEntity: {
      kind: appEntity?.getOptionalString('kind') ?? 'System',
      namespace: appEntity?.getOptionalString('namespace') ?? 'default',
    },
    opencostBaseUrl: opencost?.getOptionalString('baseUrl'),
    opencostLabelKey:
      opencost?.getOptionalString('labelKey') ?? 'app.kubernetes.io/part-of',
    platformNamespaces: opencost?.getOptionalStringArray(
      'platformNamespaces',
    ) ?? [...DEFAULT_PLATFORM_NAMESPACES],
    thanosBaseUrl: thanos?.getOptionalString('baseUrl'),
    environments: readEnvironments(
      usage?.getOptionalStringArray('environments') ?? ['dev'],
      [namespaceTemplate, databaseTemplate],
    ),
    namespaceTemplate,
    databaseTemplate,
    volumeStorageClass: readStorageClass(
      usage?.getOptionalString('volumeStorageClass'),
    ),
    databaseVcpus: readDatabaseVcpus(usage?.getOptionalNumber('databaseVcpus')),
    databaseIdle: readDatabaseIdle(usage?.getOptionalString('databaseIdle')),
    databaseMetricSelector: readDatabaseMetricSelector(
      usage?.getOptionalString('databaseMetricSelector'),
    ),
    sharedServices: costExplorer?.getOptionalStringArray('sharedServices') ?? [
      ...DEFAULT_SHARED_SERVICES,
    ],
    linkedAccountId: readLinkedAccountId(
      costExplorer?.getOptionalString('linkedAccountId'),
    ),
  };
}

function readCostInsightsAwsConfigCostExplorer(
  config: Config | undefined,
): CostInsightsAwsConfigCostExplorer {
  const root = config?.getOptionalConfig('costExplorer');

  const metric = root?.getOptionalString('costMetric') || 'UnblendedCost';

  if (
    !Object.values(CostInsightsAwsConfigCostExplorerMetricEnum).includes(
      metric as CostInsightsAwsConfigCostExplorerMetricEnum,
    )
  ) {
    throw new Error(
      `Invalid config value for  aws.costExplorer.costMetric. Accepted values are: ${Object.values(
        CostInsightsAwsConfigCostExplorerMetricEnum,
      ).join(', ')}`,
    );
  }

  return {
    accountId: root?.getOptionalString('accountId'),
    region: root?.getOptionalString('region'),
    costMetric: metric as CostInsightsAwsConfigCostExplorerMetricEnum,
  };
}

function readCostInsightsAwsConfigCache(
  config: Config | undefined,
): CostInsightsAwsConfigCache {
  const root = config?.getOptionalConfig('cache');

  return {
    enable: root?.getOptionalBoolean('enable') ?? true,
    defaultTtl: root?.getOptionalNumber('defaultTtl') || 86400000,
    readTimeout: root?.getOptionalNumber('readTimeout') || 1000,
  };
}

function readCostInsightsAwsConfigEntityGroups(
  config: Config | undefined,
): CostInsightsAwsConfigEntityGroup[] {
  if (config) {
    return (
      config.getOptionalConfigArray('entityGroups')?.map(group => ({
        kind: group.getString('kind'),
        groups: group.getConfigArray('groups')?.map(g => ({
          name: g.getString('name'),
          key: g.getString('key'),
          type: g.getString('type'),
        })),
      })) || []
    );
  }

  return [];
}
