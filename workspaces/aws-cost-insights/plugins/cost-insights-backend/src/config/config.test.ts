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

function costPerAppWith(usage: Record<string, string | number>) {
  return readCostInsightsAwsConfig(
    new ConfigReader({ aws: { costInsights: { usage } } }),
  ).costPerApp;
}

describe('database settings of the cost per app', () => {
  it('leaves unused database capacity in Unassigned by default', () => {
    expect(costPerAppWith({}).databaseIdle).toBe('platform');
  });

  it('accepts sharing unused database capacity among the apps', () => {
    expect(costPerAppWith({ databaseIdle: 'share' }).databaseIdle).toBe(
      'share',
    );
  });

  it('refuses an unknown rule for unused database capacity', () => {
    expect(() => costPerAppWith({ databaseIdle: 'owner' })).toThrow(
      /databaseIdle/,
    );
  });

  it('reads the vCPU count of the database server', () => {
    expect(costPerAppWith({ databaseVcpus: 2 }).databaseVcpus).toBe(2);
  });

  it('leaves the vCPU count unset when it is not configured', () => {
    expect(costPerAppWith({}).databaseVcpus).toBeUndefined();
  });

  it('refuses a vCPU count that is not above 0', () => {
    expect(() => costPerAppWith({ databaseVcpus: 0 })).toThrow(/databaseVcpus/);
  });

  it('leaves the database metric selector empty, which covers every server, when it is not configured', () => {
    expect(costPerAppWith({}).databaseMetricSelector).toBe('');
  });

  it('reads label matchers that name one database server', () => {
    expect(
      costPerAppWith({
        databaseMetricSelector: 'job="postgres-exporter-example"',
      }).databaseMetricSelector,
    ).toBe('job="postgres-exporter-example"');
  });

  it('refuses a database metric selector that is not label matchers', () => {
    expect(() =>
      costPerAppWith({ databaseMetricSelector: 'job="a"} or vector(1' }),
    ).toThrow(/databaseMetricSelector/);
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

  it('leaves the linked account unset when it is not configured', () => {
    expect(
      costExplorerWith({ accountId: '111111111111' }).costPerApp
        .linkedAccountId,
    ).toBeUndefined();
  });

  it('refuses a linked account that is not a 12-digit id', () => {
    expect(() => costExplorerWith({ linkedAccountId: '7303354483' })).toThrow(
      /linkedAccountId/,
    );
  });
});
