/**
 * Copyright Amazon.com, Inc. or its affiliates. All Rights Reserved.
 * Licensed under the Apache License, Version 2.0 (the "License").
 * You may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *   http://www.apache.org/licenses/LICENSE-2.0
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

import {
  CostExplorerClient,
  GetCostAndUsageCommand,
  GetDimensionValuesCommand,
  Granularity,
} from '@aws-sdk/client-cost-explorer';
import { Entity, CompoundEntityRef } from '@backstage/catalog-model';
import { ConfigReader } from '@backstage/config';
import { mockClient } from 'aws-sdk-client-mock';
import { CostExplorerCostInsightsAwsService } from './CostExplorerCostInsightsAwsService';
import {
  DefaultAwsCredentialsManager,
  AwsCredentialProvider,
  AwsCredentialProviderOptions,
} from '@backstage/integration-aws-node';
import {
  COST_INSIGHTS_AWS_ACCOUNT_ID_ANNOTATION,
  COST_INSIGHTS_AWS_COST_CATEGORY_ANNOTATION,
  COST_INSIGHTS_AWS_TAGS_ANNOTATION,
} from '@aws/cost-insights-plugin-for-backstage-common';
import { mockCredentials, mockServices } from '@backstage/backend-test-utils';
import { CatalogService } from '@backstage/plugin-catalog-node';
import { readCostInsightsAwsConfig } from '../config';

function getMockCredentialProvider(): Promise<AwsCredentialProvider> {
  return Promise.resolve({
    sdkCredentialProvider: async () => {
      return Promise.resolve({
        accessKeyId: 'MY_ACCESS_KEY_ID',
        secretAccessKey: 'MY_SECRET_ACCESS_KEY',
      });
    },
  });
}

const getCredProviderMock = jest.spyOn(
  DefaultAwsCredentialsManager.prototype,
  'getCredentialProvider',
);

const credentials = mockCredentials.user('user:default/guest');

const mockCatalog: jest.Mocked<CatalogService> = {
  getEntityByRef: jest.fn(),
} as any as jest.Mocked<CatalogService>;

const entityRef: CompoundEntityRef = {
  kind: 'Component',
  namespace: 'foo',
  name: 'bar',
};

const costExplorerMock = mockClient(CostExplorerClient);
costExplorerMock.onAnyCommand().resolves({});

const logger = mockServices.logger.mock();

describe('CostExplorerCostInsightsAwsService', () => {
  beforeEach(() => {
    jest.resetAllMocks();
    costExplorerMock.reset();
  });

  async function configureService(
    configData: any,
    entityData: any,
  ): Promise<CostExplorerCostInsightsAwsService> {
    const config = new ConfigReader(configData);
    mockCatalog.getEntityByRef.mockReturnValueOnce(
      Promise.resolve(entityData as Entity),
    );

    getCredProviderMock.mockImplementation((_?: AwsCredentialProviderOptions) =>
      getMockCredentialProvider(),
    );

    const pluginConfig = readCostInsightsAwsConfig(config);
    const credentialsManager = DefaultAwsCredentialsManager.fromConfig(config);

    return await CostExplorerCostInsightsAwsService.fromConfig(pluginConfig, {
      logger,
      catalogService: mockCatalog,
      credentialsManager,
    });
  }

  describe('getCatalogEntityRangeCost', () => {
    it('returns cost data with tags annotation', async () => {
      costExplorerMock.on(GetCostAndUsageCommand).resolves({
        ResultsByTime: [
          {
            TimePeriod: { Start: '2024-01-01', End: '2024-01-02' },
            Total: { UnblendedCost: { Amount: '100.50', Unit: 'USD' } },
            Groups: [],
          },
          {
            TimePeriod: { Start: '2024-01-02', End: '2024-01-03' },
            Total: { UnblendedCost: { Amount: '150.75', Unit: 'USD' } },
            Groups: [],
          },
        ],
      });

      const service = await configureService(
        {},
        {
          kind: 'Component',
          metadata: {
            name: 'test-component',
            annotations: {
              [COST_INSIGHTS_AWS_TAGS_ANNOTATION]: 'component=test',
            },
          },
        },
      );

      const response = await service.getCatalogEntityRangeCost({
        entityRef,
        startDate: new Date('2024-01-03'),
        endDate: new Date('2024-01-01'),
        granularity: Granularity.DAILY,
        credentials,
      });

      expect(response.id).toBe('test-component');
      expect(response.aggregation).toHaveLength(2);
      expect(response.aggregation[0].amount).toBe(100.5);
      expect(response.aggregation[1].amount).toBe(150.75);
    });

    it('returns cost data with cost category annotation', async () => {
      costExplorerMock.on(GetCostAndUsageCommand).resolves({
        ResultsByTime: [
          {
            TimePeriod: { Start: '2024-01-01', End: '2024-01-02' },
            Total: { UnblendedCost: { Amount: '200.00', Unit: 'USD' } },
            Groups: [],
          },
        ],
      });

      const service = await configureService(
        {},
        {
          kind: 'Component',
          metadata: {
            name: 'test-component',
            annotations: {
              [COST_INSIGHTS_AWS_COST_CATEGORY_ANNOTATION]: 'category=prod',
            },
          },
        },
      );

      const response = await service.getCatalogEntityRangeCost({
        entityRef,
        startDate: new Date('2024-01-02'),
        endDate: new Date('2024-01-01'),
        granularity: Granularity.DAILY,
        credentials,
      });

      expect(response.id).toBe('test-component');
      expect(response.aggregation).toHaveLength(1);
      expect(response.aggregation[0].amount).toBe(200);
    });

    it('handles grouped costs', async () => {
      costExplorerMock
        .on(GetCostAndUsageCommand, {
          GroupBy: undefined,
        })
        .resolves({
          ResultsByTime: [
            {
              TimePeriod: { Start: '2024-01-01', End: '2024-01-02' },
              Total: { UnblendedCost: { Amount: '100.00', Unit: 'USD' } },
              Groups: [],
            },
          ],
        })
        .on(GetCostAndUsageCommand, {
          GroupBy: [{ Type: 'DIMENSION', Key: 'SERVICE' }],
        })
        .resolves({
          ResultsByTime: [
            {
              TimePeriod: { Start: '2024-01-01', End: '2024-01-02' },
              Groups: [
                {
                  Keys: ['EC2'],
                  Metrics: { UnblendedCost: { Amount: '50.00', Unit: 'USD' } },
                },
                {
                  Keys: ['S3'],
                  Metrics: { UnblendedCost: { Amount: '50.00', Unit: 'USD' } },
                },
              ],
            },
          ],
        });

      const service = await configureService(
        {
          aws: {
            costInsights: {
              entityGroups: [
                {
                  kind: 'Component',
                  groups: [
                    {
                      name: 'service',
                      key: 'SERVICE',
                      type: 'DIMENSION',
                    },
                  ],
                },
              ],
            },
          },
        },
        {
          kind: 'Component',
          metadata: {
            name: 'test-component',
            annotations: {
              [COST_INSIGHTS_AWS_TAGS_ANNOTATION]: 'component=test',
            },
          },
        },
      );

      const response = await service.getCatalogEntityRangeCost({
        entityRef,
        startDate: new Date('2024-01-02'),
        endDate: new Date('2024-01-01'),
        granularity: Granularity.DAILY,
        credentials,
      });

      expect(response.groupedCosts).toBeDefined();
      expect(response.groupedCosts!.service).toHaveLength(2);
      expect(response.groupedCosts!.service[0].id).toBe('EC2');
      expect(response.groupedCosts!.service[1].id).toBe('S3');
    });

    it('throws on missing entity', async () => {
      const service = await configureService({}, undefined);

      await expect(
        service.getCatalogEntityRangeCost({
          entityRef,
          startDate: new Date('2024-01-02'),
          endDate: new Date('2024-01-01'),
          granularity: Granularity.DAILY,
          credentials,
        }),
      ).rejects.toThrow("Couldn't find entity with name: component:foo/bar");
    });

    it('throws on missing annotation', async () => {
      const service = await configureService(
        {},
        {
          metadata: {
            name: 'test-component',
            annotations: {},
          },
        },
      );

      await expect(
        service.getCatalogEntityRangeCost({
          entityRef,
          startDate: new Date('2024-01-02'),
          endDate: new Date('2024-01-01'),
          granularity: Granularity.DAILY,
          credentials,
        }),
      ).rejects.toThrow('Annotation not found on entity');
    });

    it('ANDs a LINKED_ACCOUNT filter when the entity carries a valid account-id annotation', async () => {
      costExplorerMock.on(GetCostAndUsageCommand).resolves({
        ResultsByTime: [
          {
            TimePeriod: { Start: '2024-01-01', End: '2024-01-02' },
            Total: { UnblendedCost: { Amount: '100.00', Unit: 'USD' } },
            Groups: [],
          },
        ],
      });

      const service = await configureService(
        {},
        {
          kind: 'Component',
          metadata: {
            name: 'test-component',
            annotations: {
              [COST_INSIGHTS_AWS_TAGS_ANNOTATION]: 'component=test',
              [COST_INSIGHTS_AWS_ACCOUNT_ID_ANNOTATION]: '111111111111',
            },
          },
        },
      );

      await service.getCatalogEntityRangeCost({
        entityRef,
        startDate: new Date('2024-01-02'),
        endDate: new Date('2024-01-01'),
        granularity: Granularity.DAILY,
        credentials,
      });

      const calls = costExplorerMock.commandCalls(GetCostAndUsageCommand);
      expect(calls[0].args[0].input.Filter).toEqual({
        And: [
          { Tags: { Key: 'component', Values: ['test'] } },
          { Dimensions: { Key: 'LINKED_ACCOUNT', Values: ['111111111111'] } },
        ],
      });
    });

    it('falls back to the plain filter when the account-id annotation is absent', async () => {
      costExplorerMock.on(GetCostAndUsageCommand).resolves({
        ResultsByTime: [
          {
            TimePeriod: { Start: '2024-01-01', End: '2024-01-02' },
            Total: { UnblendedCost: { Amount: '100.00', Unit: 'USD' } },
            Groups: [],
          },
        ],
      });

      const service = await configureService(
        {},
        {
          kind: 'Component',
          metadata: {
            name: 'test-component',
            annotations: {
              [COST_INSIGHTS_AWS_TAGS_ANNOTATION]: 'component=test',
            },
          },
        },
      );

      await service.getCatalogEntityRangeCost({
        entityRef,
        startDate: new Date('2024-01-02'),
        endDate: new Date('2024-01-01'),
        granularity: Granularity.DAILY,
        credentials,
      });

      const calls = costExplorerMock.commandCalls(GetCostAndUsageCommand);
      expect(calls[0].args[0].input.Filter).toEqual({
        Tags: { Key: 'component', Values: ['test'] },
      });
    });

    it('ignores an invalid account-id annotation value and falls back to the plain filter', async () => {
      costExplorerMock.on(GetCostAndUsageCommand).resolves({
        ResultsByTime: [
          {
            TimePeriod: { Start: '2024-01-01', End: '2024-01-02' },
            Total: { UnblendedCost: { Amount: '100.00', Unit: 'USD' } },
            Groups: [],
          },
        ],
      });

      const service = await configureService(
        {},
        {
          kind: 'Component',
          metadata: {
            name: 'test-component',
            annotations: {
              [COST_INSIGHTS_AWS_TAGS_ANNOTATION]: 'component=test',
              [COST_INSIGHTS_AWS_ACCOUNT_ID_ANNOTATION]: 'not-an-account-id',
            },
          },
        },
      );

      await service.getCatalogEntityRangeCost({
        entityRef,
        startDate: new Date('2024-01-02'),
        endDate: new Date('2024-01-01'),
        granularity: Granularity.DAILY,
        credentials,
      });

      const calls = costExplorerMock.commandCalls(GetCostAndUsageCommand);
      expect(calls[0].args[0].input.Filter).toEqual({
        Tags: { Key: 'component', Values: ['test'] },
      });
      expect(logger.warn).toHaveBeenCalledWith(
        expect.stringContaining(COST_INSIGHTS_AWS_ACCOUNT_ID_ANNOTATION),
      );
    });
  });

  describe('getCatalogEntityDailyCost', () => {
    it('returns daily cost data', async () => {
      costExplorerMock.on(GetCostAndUsageCommand).resolves({
        ResultsByTime: [
          {
            TimePeriod: { Start: '2024-01-01', End: '2024-01-02' },
            Total: { UnblendedCost: { Amount: '100.00', Unit: 'USD' } },
            Groups: [],
          },
        ],
      });

      const service = await configureService(
        {},
        {
          kind: 'Component',
          metadata: {
            name: 'test-component',
            annotations: {
              [COST_INSIGHTS_AWS_TAGS_ANNOTATION]: 'component=test',
            },
          },
        },
      );

      const response = await service.getCatalogEntityDailyCost({
        entityRef,
        intervals: 'R1/P30D/2024-01-31T00:00:00Z',
        credentials,
      });

      expect(response.id).toBe('test-component');
      expect(response.aggregation).toHaveLength(1);
    });

    it('throws on invalid interval format', async () => {
      const service = await configureService(
        {},
        {
          kind: 'Component',
          metadata: {
            name: 'test-component',
            annotations: {
              [COST_INSIGHTS_AWS_TAGS_ANNOTATION]: 'component=test',
            },
          },
        },
      );

      await expect(
        service.getCatalogEntityDailyCost({
          entityRef,
          intervals: 'invalid',
          credentials,
        }),
      ).rejects.toThrow('Incorrect interval for invalid');
    });
  });

  describe('listProjects', () => {
    it('returns linked accounts as projects, following pagination', async () => {
      costExplorerMock
        .on(GetDimensionValuesCommand)
        .resolvesOnce({
          DimensionValues: [
            { Value: '111111111111', Attributes: { description: 'dev' } },
          ],
          NextPageToken: 'next',
        })
        .resolvesOnce({
          DimensionValues: [
            { Value: '222222222222', Attributes: { description: 'prod' } },
            { Value: undefined },
          ],
        });

      const service = await configureService({}, undefined);

      const projects = await service.listProjects({ credentials });

      expect(projects).toEqual([
        { id: '111111111111', name: 'dev' },
        { id: '222222222222', name: 'prod' },
      ]);

      const calls = costExplorerMock.commandCalls(GetDimensionValuesCommand);
      expect(calls).toHaveLength(2);
      expect(calls[0].args[0].input.Dimension).toBe('LINKED_ACCOUNT');
    });
  });

  describe('getProjectDailyCost', () => {
    it('returns daily cost filtered by linked account', async () => {
      costExplorerMock.on(GetCostAndUsageCommand).resolves({
        ResultsByTime: [
          {
            TimePeriod: { Start: '2024-01-01', End: '2024-01-02' },
            Total: { UnblendedCost: { Amount: '10.00', Unit: 'USD' } },
            Groups: [],
          },
          {
            TimePeriod: { Start: '2024-01-02', End: '2024-01-03' },
            Total: { UnblendedCost: { Amount: '20.00', Unit: 'USD' } },
            Groups: [],
          },
        ],
      });

      const service = await configureService({}, undefined);

      const response = await service.getProjectDailyCost({
        project: '111111111111',
        intervals: 'R2/P30D/2024-01-31',
        credentials,
      });

      expect(response.id).toBe('111111111111');
      expect(response.aggregation).toHaveLength(2);
      expect(response.aggregation[1].amount).toBe(20.0);

      const calls = costExplorerMock.commandCalls(GetCostAndUsageCommand);
      expect(calls[0].args[0].input.Filter).toEqual({
        Dimensions: {
          Key: 'LINKED_ACCOUNT',
          Values: ['111111111111'],
        },
      });
    });

    it('includes grouped costs for Project entityGroups', async () => {
      costExplorerMock
        .on(GetCostAndUsageCommand)
        .resolvesOnce({
          ResultsByTime: [
            {
              TimePeriod: { Start: '2024-01-01', End: '2024-01-02' },
              Total: { UnblendedCost: { Amount: '10.00', Unit: 'USD' } },
              Groups: [],
            },
          ],
        })
        .resolvesOnce({
          ResultsByTime: [
            {
              TimePeriod: { Start: '2024-01-01', End: '2024-01-02' },
              Groups: [
                {
                  Keys: ['EC2'],
                  Metrics: { UnblendedCost: { Amount: '7.00', Unit: 'USD' } },
                },
                {
                  Keys: ['S3'],
                  Metrics: { UnblendedCost: { Amount: '3.00', Unit: 'USD' } },
                },
              ],
            },
          ],
        });

      const service = await configureService(
        {
          aws: {
            costInsights: {
              entityGroups: [
                {
                  kind: 'Project',
                  groups: [
                    {
                      name: 'service',
                      key: 'SERVICE',
                      type: 'DIMENSION',
                    },
                  ],
                },
              ],
            },
          },
        },
        undefined,
      );

      const response = await service.getProjectDailyCost({
        project: '111111111111',
        intervals: 'R2/P30D/2024-01-31',
        credentials,
      });

      expect(response.groupedCosts).toBeDefined();
      expect(response.groupedCosts!.service).toHaveLength(2);
      expect(response.groupedCosts!.service[0].id).toBe('EC2');
    });

    it('reads every page of the grouped costs', async () => {
      const page = (service: string, amount: string, next?: string) => ({
        NextPageToken: next,
        ResultsByTime: [
          {
            TimePeriod: { Start: '2024-01-01', End: '2024-01-02' },
            Groups: [
              {
                Keys: [service],
                Metrics: { UnblendedCost: { Amount: amount, Unit: 'USD' } },
              },
            ],
          },
        ],
      });
      costExplorerMock
        .on(GetCostAndUsageCommand)
        .resolvesOnce({
          ResultsByTime: [
            {
              TimePeriod: { Start: '2024-01-01', End: '2024-01-02' },
              Total: { UnblendedCost: { Amount: '10.00', Unit: 'USD' } },
              Groups: [],
            },
          ],
        })
        .resolvesOnce(page('EC2', '7.00', 'page-2'))
        .resolvesOnce(page('S3', '3.00'));
      const service = await configureService(
        {
          aws: {
            costInsights: {
              entityGroups: [
                {
                  kind: 'Project',
                  groups: [
                    { name: 'service', key: 'SERVICE', type: 'DIMENSION' },
                  ],
                },
              ],
            },
          },
        },
        undefined,
      );

      const response = await service.getProjectDailyCost({
        project: '111111111111',
        intervals: 'R2/P30D/2024-01-31',
        credentials,
      });

      expect(response.groupedCosts!.service.map(({ id }) => id)).toEqual([
        'EC2',
        'S3',
      ]);
      const calls = costExplorerMock.commandCalls(GetCostAndUsageCommand);
      expect(calls[2].args[0].input.NextPageToken).toBe('page-2');
    });

    it('throws on invalid interval format', async () => {
      const service = await configureService({}, undefined);

      await expect(
        service.getProjectDailyCost({
          project: '111111111111',
          intervals: 'invalid',
          credentials,
        }),
      ).rejects.toThrow('Incorrect interval for invalid');
    });
  });

  describe('getOrgDailyCost', () => {
    it('returns org-wide daily cost with no filter', async () => {
      costExplorerMock.on(GetCostAndUsageCommand).resolves({
        ResultsByTime: [
          {
            TimePeriod: { Start: '2024-01-01', End: '2024-01-02' },
            Total: { UnblendedCost: { Amount: '500.00', Unit: 'USD' } },
            Groups: [],
          },
        ],
      });

      const service = await configureService({}, undefined);

      const response = await service.getOrgDailyCost({
        intervals: 'R1/P30D/2024-01-31',
        credentials,
      });

      expect(response.id).toBe('org');
      expect(response.aggregation).toHaveLength(1);
      expect(response.aggregation[0].amount).toBe(500);

      const calls = costExplorerMock.commandCalls(GetCostAndUsageCommand);
      expect(calls[0].args[0].input.Filter).toBeUndefined();
    });

    it('includes grouped costs for Project entityGroups', async () => {
      costExplorerMock
        .on(GetCostAndUsageCommand)
        .resolvesOnce({
          ResultsByTime: [
            {
              TimePeriod: { Start: '2024-01-01', End: '2024-01-02' },
              Total: { UnblendedCost: { Amount: '10.00', Unit: 'USD' } },
              Groups: [],
            },
          ],
        })
        .resolvesOnce({
          ResultsByTime: [
            {
              TimePeriod: { Start: '2024-01-01', End: '2024-01-02' },
              Groups: [
                {
                  Keys: ['EC2'],
                  Metrics: { UnblendedCost: { Amount: '7.00', Unit: 'USD' } },
                },
                {
                  Keys: ['S3'],
                  Metrics: { UnblendedCost: { Amount: '3.00', Unit: 'USD' } },
                },
              ],
            },
          ],
        });

      const service = await configureService(
        {
          aws: {
            costInsights: {
              entityGroups: [
                {
                  kind: 'Project',
                  groups: [
                    {
                      name: 'service',
                      key: 'SERVICE',
                      type: 'DIMENSION',
                    },
                  ],
                },
              ],
            },
          },
        },
        undefined,
      );

      const response = await service.getOrgDailyCost({
        intervals: 'R2/P30D/2024-01-31',
        credentials,
      });

      expect(response.groupedCosts).toBeDefined();
      expect(response.groupedCosts!.service).toHaveLength(2);
      expect(response.groupedCosts!.service[0].id).toBe('EC2');

      const calls = costExplorerMock.commandCalls(GetCostAndUsageCommand);
      expect(calls[1].args[0].input.Filter).toBeUndefined();
    });

    it('throws on invalid interval format', async () => {
      const service = await configureService({}, undefined);

      await expect(
        service.getOrgDailyCost({
          intervals: 'invalid',
          credentials,
        }),
      ).rejects.toThrow('Incorrect interval for invalid');
    });
  });
});
