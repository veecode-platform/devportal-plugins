import { render, screen } from '@testing-library/react';
import { TestApiProvider, mockApis } from '@backstage/test-utils';
import {
  discoveryApiRef,
  errorApiRef,
  fetchApiRef,
  DiscoveryApi,
  ErrorApi,
  FetchApi,
} from '@backstage/core-plugin-api';
import { translationApiRef } from '@backstage/core-plugin-api/alpha';
import { Entity } from '@backstage/catalog-model';
import { EntityClusterCostCard } from './EntityClusterCostCard';

const SELECTOR = 'backstage.io/kubernetes-label-selector';
const ENTITY_URL =
  'http://localhost:7007/api/cost-insights-aws/v1/cluster-cost/entity/default/Component/sample-app';

let mockCurrentEntity: Entity;

jest.mock('@backstage/plugin-catalog-react', () => ({
  useEntity: () => ({ entity: mockCurrentEntity }),
}));

const mockDiscoveryApi = {
  getBaseUrl: jest
    .fn()
    .mockResolvedValue('http://localhost:7007/api/cost-insights-aws'),
} as unknown as DiscoveryApi;

const mockErrorApi = {
  post: jest.fn(),
  error$: jest.fn(),
} as unknown as ErrorApi;

function entityWith(annotations: Record<string, string>): Entity {
  return {
    apiVersion: 'backstage.io/v1alpha1',
    kind: 'Component',
    metadata: { name: 'sample-app', annotations },
  };
}

// The backend answers the entity route with one of these replies.
type Reply = { ok: boolean; status: number; body: unknown };

function renderCard(reply: Reply) {
  const mockFetchApi = {
    fetch: jest.fn().mockResolvedValue({
      ok: reply.ok,
      status: reply.status,
      statusText: '',
      json: jest.fn().mockResolvedValue(reply.body),
    }),
  };

  render(
    <TestApiProvider
      apis={[
        [translationApiRef, mockApis.translation()],
        [errorApiRef, mockErrorApi],
        [discoveryApiRef, mockDiscoveryApi],
        [fetchApiRef, mockFetchApi as unknown as FetchApi],
      ]}
    >
      <EntityClusterCostCard />
    </TestApiProvider>,
  );

  return mockFetchApi;
}

const answered = (allocation: unknown): Reply => ({
  ok: true,
  status: 200,
  body: { window: '7d', allocation },
});

describe('EntityClusterCostCard', () => {
  it('sends the entity reference, and shows only the 7-day figures', async () => {
    mockCurrentEntity = entityWith({
      [SELECTOR]: 'app.kubernetes.io/part-of=sample-app',
    });
    const fetchApi = renderCard(
      answered({
        name: 'sample-app',
        cpuCost: 3,
        ramCost: 4,
        totalCost: 7,
        efficiency: 0.5,
      }),
    );

    expect(await screen.findByText('$7.00')).toBeInTheDocument();
    expect(screen.getByText('CPU Cost (7 days)')).toBeInTheDocument();
    expect(screen.getByText('50.0%')).toBeInTheDocument();
    expect(screen.queryByText('$30.00')).toBeNull();
    expect(fetchApi.fetch).toHaveBeenCalledWith(ENTITY_URL);
  });

  it('never sends a namespace or a label, even when the entity has annotations for them', async () => {
    mockCurrentEntity = entityWith({
      [SELECTOR]: 'app.kubernetes.io/part-of=sample-app',
      'backstage.io/kubernetes-namespace': 'shared-namespace',
    });
    const fetchApi = renderCard(answered(null));

    await screen.findByText(
      'No workload found in the cluster for this identifier in the last 7 days.',
    );
    expect(fetchApi.fetch).toHaveBeenCalledWith(ENTITY_URL);
    expect(fetchApi.fetch.mock.calls[0][0]).not.toContain('shared-namespace');
    expect(fetchApi.fetch.mock.calls[0][0]).not.toContain('part-of');
  });

  it('shows a dash with its reason, never a zero, for a figure the cluster did not report', async () => {
    mockCurrentEntity = entityWith({
      [SELECTOR]: 'app.kubernetes.io/part-of=sample-app',
    });
    renderCard(
      answered({
        name: 'sample-app',
        cpuCost: null,
        ramCost: null,
        totalCost: 7,
        efficiency: null,
      }),
    );

    expect(await screen.findByText('$7.00')).toBeInTheDocument();
    expect(
      screen.getByRole('button', {
        name: 'The cluster did not report efficiency for this app in the last 7 days.',
      }),
    ).toBeInTheDocument();
    expect(screen.queryByText('$0.00')).toBeNull();
    expect(screen.queryByText('0.0%')).toBeNull();
  });

  it('shows the no-workload message when the cluster has no row for the entity', async () => {
    mockCurrentEntity = entityWith({});
    renderCard(answered(null));

    expect(
      await screen.findByText(
        'No workload found in the cluster for this identifier in the last 7 days.',
      ),
    ).toBeInTheDocument();
  });

  it('says the cost is off when the portal has no OpenCost address', async () => {
    mockCurrentEntity = entityWith({});
    renderCard({
      ok: false,
      status: 503,
      body: {
        error: 'cluster cost is not configured on this portal',
        code: 'opencost-not-configured',
      },
    });

    expect(
      await screen.findByText(
        'In-cluster spend is off on this portal, because its source is not configured.',
      ),
    ).toBeInTheDocument();
    expect(screen.queryByText(/Unable to load/)).toBeNull();
  });

  it('asks for the cost read permission when the backend refuses the read', async () => {
    mockCurrentEntity = entityWith({});
    renderCard({
      ok: false,
      status: 403,
      body: { error: 'the cost read permission is needed' },
    });

    expect(
      await screen.findByText(
        'Reading the in-cluster spend of this entity needs the cost read permission, because its cost annotations can point at another app.',
      ),
    ).toBeInTheDocument();
  });

  it('shows the error when the backend cannot read OpenCost', async () => {
    mockCurrentEntity = entityWith({});
    renderCard({
      ok: false,
      status: 502,
      body: { error: 'cost source is unavailable', source: 'opencost' },
    });

    expect(
      await screen.findByText(/Unable to load in-cluster spend: /),
    ).toBeInTheDocument();
  });
});
