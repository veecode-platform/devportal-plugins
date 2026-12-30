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

import { ConfigReader } from '@backstage/config';
import { readCostInsightsAwsConfig } from './config';

function costExplorerWith(costExplorer: Record<string, string>) {
  return readCostInsightsAwsConfig(
    new ConfigReader({ aws: { costInsights: { costExplorer } } }),
  );
}

function costPerAppWith(usage: Record<string, string | number | string[]>) {
  return readCostInsightsAwsConfig(
    new ConfigReader({ aws: { costInsights: { usage } } }),
  ).costPerApp;
}

describe('database settings of the cost per app', () => {
  it('defaults to leaving unused capacity in Unassigned, no vCPU count and every server', () => {
    expect(costPerAppWith({})).toMatchObject({
      databaseIdle: 'platform',
      databaseVcpus: undefined,
      databaseMetricSelector: '',
    });
  });

  it('reads the idle rule, the vCPU count and the label matchers of one server', () => {
    expect(
      costPerAppWith({
        databaseIdle: 'share',
        databaseVcpus: 2,
        databaseMetricSelector: 'job="postgres-exporter-example"',
      }),
    ).toMatchObject({
      databaseIdle: 'share',
      databaseVcpus: 2,
      databaseMetricSelector: 'job="postgres-exporter-example"',
    });
  });

  it.each([
    ['databaseIdle', 'owner'],
    ['databaseVcpus', 0],
    ['databaseMetricSelector', 'job="a"} or vector(1'],
    ['volumeStorageClass', 'efs"} or vector(1'],
    ['environments', ['dev', 'd.ev']],
    ['environments', ['dev', 'qa-dev']],
    ['namespaceTemplate', '{app}'],
    ['namespaceTemplate', '{app}-{environment}-{app}'],
    ['namespaceTemplate', '{app}.*{environment}'],
    ['databaseTemplate', '{app}_{environment}"} or vector(1'],
    ['databaseMetricSelector', 'instance=~"db\\.example"'],
  ])('refuses an invalid %s: %j', (key, value) => {
    expect(() => costPerAppWith({ [key]: value })).toThrow(new RegExp(key));
  });

  it('accepts the escapes a PromQL string allows: a backslash and a quote', () => {
    const selector = String.raw`instance=~"db\\.example\\.com:9187", job!="a\"b"`;

    expect(
      costPerAppWith({ databaseMetricSelector: selector })
        .databaseMetricSelector,
    ).toBe(selector);
  });
});

describe('how the cost per app names an app', () => {
  it('defaults to a System in the default namespace, <app>-<environment> namespaces and <app>_<environment> databases', () => {
    expect(costPerAppWith({})).toMatchObject({
      appEntity: { kind: 'System', namespace: 'default' },
      environments: ['dev'],
      namespaceTemplate: '{app}-{environment}',
      databaseTemplate: '{app}_{environment}',
    });
  });

  it('reads the kind and the namespace of the entity', () => {
    const appEntity = { kind: 'Component', namespace: 'shop' };

    expect(
      readCostInsightsAwsConfig(
        new ConfigReader({ aws: { costInsights: { appEntity } } }),
      ).costPerApp.appEntity,
    ).toEqual(appEntity);
  });

  it('accepts environments that read one way in the templates', () => {
    const usage = {
      namespaceTemplate: '{environment}-{app}',
      environments: ['dev', 'qa-dev'],
    };

    expect(costPerAppWith(usage)).toMatchObject(usage);
  });

  it.each([
    ['{environment}-{app}', ['dev', 'dev-qa']],
    ['{app}{environment}', ['dev', 'predev']],
  ])(
    'with the template %s, refuses the environments %j, which read two ways',
    (namespaceTemplate, environments) => {
      expect(() => costPerAppWith({ namespaceTemplate, environments })).toThrow(
        /environments/,
      );
    },
  );
});

describe('platform defaults of the cost per app', () => {
  it('counts only kube-system as the platform, and names no storage class', () => {
    expect(costPerAppWith({})).toMatchObject({
      platformNamespaces: ['kube-system'],
      volumeStorageClass: undefined,
    });
  });
});

describe('linked account of the cost per app', () => {
  it('reads the linked account apart from the credentials account', () => {
    const config = costExplorerWith({
      accountId: '111111111111',
      linkedAccountId: '222222222222',
    });

    expect(config.costExplorer.accountId).toBe('111111111111');
    expect(config.costPerApp.linkedAccountId).toBe('222222222222');
  });

  it('refuses a linked account that is not a 12-digit id', () => {
    expect(() => costExplorerWith({ linkedAccountId: '7303354483' })).toThrow(
      /linkedAccountId/,
    );
  });
});
