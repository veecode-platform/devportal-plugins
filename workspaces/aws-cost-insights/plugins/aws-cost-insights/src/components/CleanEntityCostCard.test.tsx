/* eslint-disable jest/no-standalone-expect -- já falhavam neste arquivo antes do bump para o 1.54.9 */
// eslint-disable-next-line no-restricted-syntax -- o teste confere o próprio React
import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { TestApiProvider, mockApis } from '@backstage/test-utils';
import { errorApiRef, ErrorApi } from '@backstage/core-plugin-api';
import { translationApiRef } from '@backstage/core-plugin-api/alpha';
import {
  costInsightsApiRef,
  CostInsightsApi,
} from '@backstage-community/plugin-cost-insights';
import { CleanEntityCostCard } from './CleanEntityCostCard';

const mockEntity: import('@backstage/catalog-model').Entity = {
  apiVersion: 'backstage.io/v1alpha1',
  kind: 'Component',
  metadata: {
    name: 'test-service',
    namespace: 'default',
    annotations: {
      'backstage.io/kubernetes-namespace': 'test-namespace',
      'aws.amazon.com/cost-insights-tags': 'Name=test-service',
    },
  },
};

// Mutable so the no-annotation test can swap the entity without re-mocking the module
let currentEntity = mockEntity;

jest.mock('@backstage/plugin-catalog-react', () => ({
  useEntity: () => ({ entity: currentEntity }),
}));

describe('CleanEntityCostCard', () => {
  const mockErrorApi = {
    post: jest.fn(),
    error$: jest.fn(),
  } as unknown as ErrorApi;

  const sampleAwsCost = {
    id: 'test-service',
    aggregation: [
      { date: '2026-09-01', amount: 10 },
      { date: '2026-09-02', amount: 10 },
    ],
    groupedCosts: {
      service: [
        {
          id: 'AmazonEC2',
          aggregation: [
            { date: '2026-09-01', amount: 10 },
            { date: '2026-09-02', amount: 10 },
          ],
        },
      ],
    },
  };

  beforeEach(() => {
    expect(React).toBeDefined();
    jest.clearAllMocks();
    currentEntity = mockEntity;
  });

  const renderCard = (client: Record<string, unknown>) =>
    render(
      <TestApiProvider
        apis={[
          [translationApiRef, mockApis.translation()],
          [errorApiRef, mockErrorApi],
          [costInsightsApiRef, client as unknown as CostInsightsApi],
        ]}
      >
        <CleanEntityCostCard />
      </TestApiProvider>,
    );

  it('renders setup hint and queries nothing when the entity has no cost annotation', async () => {
    currentEntity = {
      ...mockEntity,
      metadata: {
        ...mockEntity.metadata,
        annotations: {
          'backstage.io/kubernetes-namespace': 'test-namespace',
        },
      },
    };
    const mockClient = {
      getCatalogEntityDailyCost: jest.fn(),
    };

    renderCard(mockClient);

    expect(screen.getByTestId('no-annotation-info')).toBeInTheDocument();
    expect(mockClient.getCatalogEntityDailyCost).not.toHaveBeenCalled();
  });

  it('titles the card with its own period and shows that period total', async () => {
    const mockClient = {
      getCatalogEntityDailyCost: jest
        .fn()
        .mockResolvedValue(sampleAwsCost as any),
    };

    renderCard(mockClient);

    expect(
      await screen.findByText('AWS resources with your tags · Past 30 Days'),
    ).toBeInTheDocument();
    expect(screen.getByText('Total, Past 30 Days')).toBeInTheDocument();
    expect(screen.getByText('$20.00')).toBeInTheDocument();
  });

  it('names every service in the breakdown legend', async () => {
    const twoServices = {
      id: 'test-service',
      aggregation: [{ date: '2026-09-01', amount: 15 }],
      groupedCosts: {
        service: [
          {
            id: 'AmazonEC2',
            aggregation: [{ date: '2026-09-01', amount: 10 }],
          },
          {
            id: 'AmazonS3',
            aggregation: [{ date: '2026-09-01', amount: 5 }],
          },
        ],
      },
    };
    const mockClient = {
      getCatalogEntityDailyCost: jest
        .fn()
        .mockResolvedValue(twoServices as any),
    };

    renderCard(mockClient);

    fireEvent.click(
      await screen.findByRole('tab', { name: 'Breakdown by service' }),
    );

    expect(screen.getByText('AmazonEC2')).toBeInTheDocument();
    expect(screen.getByText('AmazonS3')).toBeInTheDocument();
  });

  it('renders the error state when the AWS query fails', async () => {
    const mockClient = {
      getCatalogEntityDailyCost: jest
        .fn()
        .mockRejectedValue(new Error('AWS Rate Limit')),
    };

    renderCard(mockClient);

    await waitFor(() =>
      expect(
        screen.getByText(/Error fetching entity cost data: AWS Rate Limit/i),
      ).toBeInTheDocument(),
    );
  });
});
