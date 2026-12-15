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

import {
  CostExplorerClient,
  GetCostAndUsageCommand,
} from '@aws-sdk/client-cost-explorer';
import { mockClient } from 'aws-sdk-client-mock';
import { ConfigReader } from '@backstage/config';
import { AwsCredentialsManager } from '@backstage/integration-aws-node';
import { readCostInsightsAwsConfig } from '../config';
import { createCostPerAppSourceFromConfig } from './wiring';

const costExplorerMock = mockClient(CostExplorerClient);

// Wires the source from config, asks for a month with every HTTP source
// offline, and returns the filter of the bill request and the credentials
// manager. The bill is requested alongside the other sources, so the month
// failing does not stop it.
async function billRequestWith(costExplorer: Record<string, string>) {
  const config = readCostInsightsAwsConfig(
    new ConfigReader({
      aws: {
        costInsights: {
          costExplorer,
          opencost: { baseUrl: 'http://opencost.example' },
          thanos: { baseUrl: 'http://thanos.example' },
        },
      },
    }),
  );
  const credentialsManager = {
    getCredentialProvider: jest.fn().mockResolvedValue({
      sdkCredentialProvider: async () => ({
        accessKeyId: 'id',
        secretAccessKey: 'secret',
        sessionToken: 'session',
      }),
    }),
  };

  const source = await createCostPerAppSourceFromConfig(
    config,
    credentialsManager as unknown as AwsCredentialsManager,
  );
  await source.getReport('2026-11').catch(() => undefined);

  const [call] = costExplorerMock.commandCalls(GetCostAndUsageCommand);
  const client = call.thisValue as CostExplorerClient;
  return {
    filter: call.args[0].input.Filter,
    credentialsManager,
    credentials: await client.config.credentials(),
  };
}

describe('createCostPerAppSourceFromConfig', () => {
  beforeEach(() => {
    costExplorerMock.reset();
    costExplorerMock.on(GetCostAndUsageCommand).resolves({ ResultsByTime: [] });
    jest.spyOn(global, 'fetch').mockRejectedValue(new Error('offline'));
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('calls Cost Explorer as the credentials account and splits the linked account bill', async () => {
    const { filter, credentialsManager, credentials } = await billRequestWith({
      accountId: '111111111111',
      linkedAccountId: '222222222222',
    });

    expect(credentialsManager.getCredentialProvider).toHaveBeenCalledWith({
      accountId: '111111111111',
    });
    expect(credentials).toMatchObject({
      accessKeyId: 'id',
      sessionToken: 'session',
    });
    expect(filter).toEqual({
      Dimensions: { Key: 'LINKED_ACCOUNT', Values: ['222222222222'] },
    });
  });

  it('never filters the bill by the credentials account, and reads the whole bill without a linked account', async () => {
    const { filter } = await billRequestWith({ accountId: '111111111111' });

    expect(filter).toBeUndefined();
  });
});
