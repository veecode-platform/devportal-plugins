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

type Reply = { ok: boolean; status: number; body: unknown };

// The backend answers the yesterday route; the card asks it again on retry.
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
    getBaseUrl: jest.fn(
      async () => 'http://localhost:7007/api/cost-insights-aws',
    ),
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

const answered = (body: unknown): Reply => ({ ok: true, status: 200, body });

const YESTERDAY = { window: 'yesterday', spend: 10, efficiency: 0.375 };

describe('GlobalClusterCostCard', () => {
  it('shows yesterday’s spend and efficiency, with no monthly projection', async () => {
    const fetchApi = await renderCard([answered(YESTERDAY)]);

    expect(
      await screen.findByText('In-cluster spend yesterday'),
    ).toBeInTheDocument();
    expect(await screen.findByText('$10.00')).toBeInTheDocument();
    expect(screen.getByText('37.5%')).toBeInTheDocument();
    expect(screen.queryByText('$305.00')).toBeNull();
    expect(fetchApi.fetch).toHaveBeenCalledWith(
      'http://localhost:7007/api/cost-insights-aws/v1/cluster-cost/yesterday',
    );
  });

  it('shows dashes and one alert, never $0.00, when the cluster answer fails', async () => {
    await renderCard([{ ok: false, status: 502, body: {} }]);

    expect(
      await screen.findByText(
        'Could not read the in-cluster spend for yesterday.',
      ),
    ).toBeInTheDocument();
    expect(screen.getAllByText('—')).toHaveLength(2);
    expect(screen.queryByText('$0.00')).toBeNull();
  });

  it('treats an answer without a spend as unmeasured, not as zero', async () => {
    await renderCard([
      answered({ window: 'yesterday', spend: null, efficiency: null }),
    ]);

    expect(
      await screen.findByText(
        'Could not read the in-cluster spend for yesterday.',
      ),
    ).toBeInTheDocument();
    expect(screen.queryByText('$0.00')).toBeNull();
  });

  it('retries the cluster answer from the alert', async () => {
    const replies: Reply[] = [
      { ok: false, status: 502, body: {} },
      answered(YESTERDAY),
    ];
    await renderCard(replies);

    fireEvent.click(await screen.findByRole('button', { name: 'Try again' }));

    expect(await screen.findByText('$10.00')).toBeInTheDocument();
  });

  it('says the cost is off, with no retry, when the portal has no OpenCost address', async () => {
    await renderCard([
      {
        ok: false,
        status: 503,
        body: {
          error: 'cluster cost is not configured on this portal',
          code: 'opencost-not-configured',
        },
      },
    ]);

    expect(
      await screen.findByText(
        'In-cluster spend is off on this portal, because the backend setting aws.costInsights.opencost.baseUrl has no value.',
      ),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull();
    expect(screen.queryByText('$0.00')).toBeNull();
  });

  it('asks for the cost read permission when the backend refuses the read', async () => {
    await renderCard([
      {
        ok: false,
        status: 403,
        body: { error: 'the cost read permission is needed' },
      },
    ]);

    expect(
      await screen.findByText(
        'Reading the in-cluster spend needs the cost-insights-aws.cost.read permission.',
      ),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull();
  });
});
