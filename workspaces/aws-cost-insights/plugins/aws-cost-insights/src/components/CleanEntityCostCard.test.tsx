import { render, screen, waitFor, within } from '@testing-library/react';
import { ResponseError } from '@backstage/errors';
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

  it('shows the total of its own period, and names what it covers', async () => {
    renderCard({
      getCatalogEntityDailyCost: jest.fn().mockResolvedValue(sampleAwsCost),
    });

    expect(await screen.findByText('Total, Past 30 Days')).toBeInTheDocument();
    expect(
      screen.getByText('AWS resources of this entity'),
    ).toBeInTheDocument();
    expect(screen.getAllByText('$20.00').length).toBeGreaterThan(0);
  });

  it('lists every service of the period, highest first', async () => {
    renderCard({
      getCatalogEntityDailyCost: jest.fn().mockResolvedValue({
        id: 'test-service',
        aggregation: [{ date: '2026-09-01', amount: 15 }],
        groupedCosts: {
          service: [
            {
              id: 'AmazonS3',
              aggregation: [{ date: '2026-09-01', amount: 5 }],
            },
            {
              id: 'AmazonEC2',
              aggregation: [{ date: '2026-09-01', amount: 10 }],
            },
          ],
        },
      }),
    });

    const services = await screen.findByRole('table', { name: 'By service' });
    expect(
      within(services)
        .getAllByRole('row')
        .map(row => row.textContent),
    ).toEqual(['EC2$10.00', 'S3$5.00']);
  });

  it('shows the total of an entity whose kind is not split by service', async () => {
    renderCard({
      getCatalogEntityDailyCost: jest.fn().mockResolvedValue({
        id: 'test-service',
        aggregation: [{ date: '2026-09-01', amount: 15 }],
      }),
    });

    expect((await screen.findAllByText('$15.00')).length).toBeGreaterThan(0);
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

  it('names the missing permission when the backend refuses the cost', async () => {
    renderCard({
      getCatalogEntityDailyCost: jest.fn().mockRejectedValue(
        await ResponseError.fromResponse({
          status: 403,
          statusText: 'Forbidden',
          headers: new Headers(),
          text: async () => '',
        } as any),
      ),
    });

    expect(
      await screen.findByText(/You do not have permission to see AWS costs/),
    ).toHaveTextContent('cost-insights-aws.cost.read');
  });
});
