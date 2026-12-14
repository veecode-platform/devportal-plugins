import { fireEvent, screen } from '@testing-library/react';
import {
  renderInTestApp,
  TestApiProvider,
  mockApis,
} from '@backstage/test-utils';
import {
  discoveryApiRef,
  fetchApiRef,
  DiscoveryApi,
  FetchApi,
} from '@backstage/core-plugin-api';
import { translationApiRef } from '@backstage/core-plugin-api/alpha';
import { GlobalClusterCostCard } from './GlobalClusterCostCard';

const allocations = {
  'namespace-a': {
    name: 'namespace-a',
    cpuCost: 3,
    ramCost: 1,
    totalCost: 4,
    totalEfficiency: 0.5,
  },
  'namespace-b': {
    name: 'namespace-b',
    cpuCost: 4,
    ramCost: 2,
    totalCost: 6,
    cpuEfficiency: 0.25,
  },
};

type Reply = { ok: boolean; status: number; body: unknown };

function renderCard(replies: Reply[]) {
  const queue = [...replies];
  const fetchApi = {
    fetch: jest.fn(async () => {
      const next = queue.length > 1 ? queue.shift() : queue[0];
      return {
        ok: next!.ok,
        status: next!.status,
        statusText: '',
        json: async () => next!.body,
      };
    }),
  };
  const discoveryApi = {
    getBaseUrl: jest.fn(async () => 'http://localhost:7007/api/proxy'),
  } as unknown as DiscoveryApi;

  return renderInTestApp(
    <TestApiProvider
      apis={[
        [translationApiRef, mockApis.translation()],
        [discoveryApiRef, discoveryApi],
        [fetchApiRef, fetchApi as unknown as FetchApi],
      ]}
    >
      <GlobalClusterCostCard />
    </TestApiProvider>,
  ).then(() => fetchApi);
}

const answered = (data: unknown): Reply => ({
  ok: true,
  status: 200,
  body: { data: [data] },
});

describe('GlobalClusterCostCard', () => {
  it('shows yesterday’s spend and efficiency, with no monthly projection', async () => {
    await renderCard([answered(allocations)]);

    expect(
      await screen.findByText('In-cluster spend yesterday'),
    ).toBeInTheDocument();
    expect(await screen.findByText('$10.00')).toBeInTheDocument();
    expect(screen.getByText('37.5%')).toBeInTheDocument();
    expect(screen.queryByText('$305.00')).toBeNull();
  });

  it('shows dashes and one alert, never $0.00, when the cluster answer fails', async () => {
    await renderCard([{ ok: false, status: 503, body: {} }]);

    expect(
      await screen.findByText(
        'Could not read the in-cluster spend for yesterday.',
      ),
    ).toBeInTheDocument();
    expect(screen.getAllByText('—')).toHaveLength(2);
    expect(screen.queryByText('$0.00')).toBeNull();
  });

  it('treats an empty answer as unmeasured, not as zero', async () => {
    await renderCard([{ ok: true, status: 200, body: { data: [] } }]);

    expect(
      await screen.findByText(
        'Could not read the in-cluster spend for yesterday.',
      ),
    ).toBeInTheDocument();
    expect(screen.queryByText('$0.00')).toBeNull();
  });

  it('retries the cluster answer from the alert', async () => {
    const replies: Reply[] = [
      { ok: false, status: 503, body: {} },
      answered(allocations),
    ];
    await renderCard(replies);

    fireEvent.click(await screen.findByRole('button', { name: 'Try again' }));

    expect(await screen.findByText('$10.00')).toBeInTheDocument();
  });
});
