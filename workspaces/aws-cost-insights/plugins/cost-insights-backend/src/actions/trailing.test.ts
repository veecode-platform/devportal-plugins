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

import { mockCredentials, mockServices } from '@backstage/backend-test-utils';
import { actionsRegistryServiceMock } from '@backstage/backend-test-utils/alpha';
import { AuthorizeResult } from '@backstage/plugin-permission-common';
import { costInsightsAwsReadPermission } from '@aws/cost-insights-plugin-for-backstage-common';
import { CostInsightsAwsService } from '../service';
import { createGetTrailingCostsAction } from './trailing';

const COST = {
  id: 'component:default/shop',
  aggregation: [{ date: '2026-11-01', amount: 12 }],
  change: { ratio: 0, amount: 0 },
  groupedCosts: {},
};

function setUp(result: AuthorizeResult.ALLOW | AuthorizeResult.DENY) {
  const costInsightsAwsService: jest.Mocked<CostInsightsAwsService> = {
    getCatalogEntityRangeCost: jest.fn().mockResolvedValue(COST),
    getCatalogEntityDailyCost: jest.fn(),
    listProjects: jest.fn(),
    getProjectDailyCost: jest.fn(),
    getOrgDailyCost: jest.fn(),
  };
  const permissions = mockServices.permissions.mock({
    authorize: jest.fn().mockResolvedValue([{ result }]),
  });
  const actionsRegistry = actionsRegistryServiceMock();
  createGetTrailingCostsAction({
    costInsightsAwsService,
    actionsRegistry,
    permissions,
  });

  const credentials = mockCredentials.user('user:default/guest');
  const invoke = () =>
    actionsRegistry.invoke({
      id: 'test:get-cost-insights-aws-history',
      input: {
        kind: 'Component',
        namespace: 'default',
        name: 'shop',
        unit: 'months',
        intervalCount: 1,
      },
      credentials,
    });
  return { invoke, credentials, permissions, costInsightsAwsService };
}

describe('get-cost-insights-aws-history', () => {
  it('answers NotAllowedError and reads nothing without the cost read permission', async () => {
    const { invoke, costInsightsAwsService } = setUp(AuthorizeResult.DENY);

    await expect(invoke()).rejects.toMatchObject({ name: 'NotAllowedError' });

    expect(
      costInsightsAwsService.getCatalogEntityRangeCost,
    ).not.toHaveBeenCalled();
  });

  it('gives the cost of the entity to a caller with the cost read permission', async () => {
    const { invoke, credentials, permissions } = setUp(AuthorizeResult.ALLOW);

    await expect(invoke()).resolves.toEqual({
      output: { totalCost: COST.aggregation, groupedCosts: {} },
    });

    expect(permissions.authorize).toHaveBeenCalledWith(
      [{ permission: costInsightsAwsReadPermission }],
      { credentials },
    );
  });
});
