import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { TestApiProvider, mockApis } from '@backstage/test-utils';
import {
  discoveryApiRef,
  errorApiRef,
  fetchApiRef,
} from '@backstage/core-plugin-api';
import { translationApiRef } from '@backstage/core-plugin-api/alpha';
import { Entity } from '@backstage/catalog-model';
import { costInsightsApiRef } from '@backstage-community/plugin-cost-insights';
import { EntityAppCostContent } from './AppCostTab';

const BASE = 'http://localhost:7007/api/cost-insights-aws';
const SELECTOR = 'backstage.io/kubernetes-label-selector';
const TAGS = 'aws.amazon.com/cost-insights-tags';
const AWS_TITLE = 'AWS resources with your tags · Past 30 Days';
const CLUSTER_TITLE = 'In-cluster spend · last 7 days';

type Reply = { status: number; body: unknown };

let mockEntity: Entity;
let mockCostRead: { loading: boolean; allowed: boolean };
jest.mock('@backstage/plugin-catalog-react', () => ({
  useEntity: () => ({ entity: mockEntity }),
}));
jest.mock('@backstage/plugin-permission-react', () => ({
  usePermission: () => mockCostRead,
}));

// Fixed to 3 December 2026: open month December, default month November.
beforeEach(() => {
  jest.useFakeTimers({ now: new Date(2026, 11, 3, 12), advanceTimers: true });
  mockCostRead = { loading: false, allowed: true };
});
afterEach(() => {
  jest.useRealTimers();
  jest.clearAllMocks();
});

const line = (
  key: string,
  source: string,
  amount: number | null,
  status = 'ok',
) => ({ key, label: key, source, split: 'direct', status, amount });
const measuredCost = (month: string, total = 25) => ({
  app: 'sample-app',
  month,
  currency: 'USD',
  lines: [
    line('clusterDirect', 'opencost', 10),
    line('database', 'aws-bill', 7),
  ],
  databaseAndFiles: 7.5,
  total,
});
const incompleteCost = (month: string) => ({
  ...measuredCost(month),
  lines: [line('database', 'aws-bill', null, 'unavailable')],
  databaseAndFiles: null,
  total: null,
});

// Answers by the month in the URL; any month not overridden is measured.
const routeCosts =
  (overrides: Record<string, Reply> = {}) =>
  (url: string): Reply => {
    if (url.includes('allocation/compute')) {
      return { status: 200, body: { data: [{}] } };
    }
    const month = /month=(\d{4}-\d{2})/.exec(url)?.[1] ?? '';
    return overrides[month] ?? { status: 200, body: measuredCost(month) };
  };

const entityWith = (annotations: Record<string, string>, kind = 'System') =>
  ({
    apiVersion: 'backstage.io/v1alpha1',
    kind,
    metadata: { name: 'sample-app', annotations },
  } as Entity);
const withLabel = entityWith({ [SELECTOR]: 'app=sample-app' });

function renderFor(entity: Entity, search = '', route = routeCosts()) {
  mockEntity = entity;
  const fetchApi = {
    fetch: jest.fn(async (url: string) => {
      const { status, body } = route(url);
      return {
        ok: status < 400,
        status,
        statusText: '',
        json: async () => body,
      };
    }),
  };
  const costClient = {
    getCatalogEntityDailyCost: jest.fn().mockResolvedValue({
      id: 'sample-app',
      aggregation: [{ date: '2026-11-01', amount: 20 }],
      groupedCosts: { service: [] },
    }),
  };
  render(
    <TestApiProvider
      apis={[
        [translationApiRef, mockApis.translation()],
        [errorApiRef, { post: jest.fn(), error$: jest.fn() } as any],
        [discoveryApiRef, { getBaseUrl: async () => BASE } as any],
        [fetchApiRef, fetchApi as any],
        [costInsightsApiRef, costClient as any],
      ]}
    >
      <MemoryRouter
        initialEntries={[`/catalog/default/component/x/costs${search}`]}
      >
        <EntityAppCostContent />
      </MemoryRouter>
    </TestApiProvider>,
  );
  const urls = (part: string) =>
    fetchApi.fetch.mock.calls
      .map(([u]) => String(u))
      .filter(u => u.includes(part));
  return { urls, costClient };
}

describe('EntityAppCostContent', () => {
  it('shows the default month from the owner route, without the cluster card', async () => {
    const { urls } = renderFor(withLabel);

    expect(
      await screen.findByRole('heading', { name: 'Cost of sample-app' }),
    ).toBeInTheDocument();
    expect(await screen.findByText('$25.00')).toBeInTheDocument();
    expect(screen.getByText('in November 2026')).toBeInTheDocument();
    expect(
      within(
        screen.getByText(/Database \+ files/).parentElement as HTMLElement,
      ).getByText('$7.50'),
    ).toBeInTheDocument();
    expect(screen.getByText('Your app in the cluster')).toBeInTheDocument();
    expect(screen.getByText('$10.00')).toBeInTheDocument();
    expect(screen.queryByText(CLUSTER_TITLE)).toBeNull();
    expect(urls('cost-per-app')).toContain(
      `${BASE}/v1/cost-per-app/entity/default/System/sample-app?month=2026-11`,
    );
  });

  it('names the failing source, and Try again asks for the month once more', async () => {
    let attempts = 0;
    const route = (url: string): Reply => {
      if (url.includes('month=2026-11')) attempts += 1;
      return url.includes('month=2026-11') && attempts === 1
        ? { status: 502, body: { error: 'down', source: 'aws-bill' } }
        : routeCosts()(url);
    };
    const { urls } = renderFor(withLabel, '', route);

    expect(
      await screen.findByText('Could not read the AWS bill for this month.'),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));

    expect(await screen.findByText('$25.00')).toBeInTheDocument();
    expect(urls('month=2026-11')).toHaveLength(2);
  });

  it('says there is no cost when the month answers not found', async () => {
    renderFor(
      withLabel,
      '',
      routeCosts({ '2026-11': { status: 404, body: { error: 'no cost' } } }),
    );

    expect(
      await screen.findByText(
        'No cost recorded for sample-app in November 2026.',
      ),
    ).toBeInTheDocument();
  });

  it('names the unmeasured line when the total is incomplete, and shows no zero', async () => {
    const incomplete = { status: 200, body: incompleteCost('2026-11') };
    renderFor(withLabel, '', routeCosts({ '2026-11': incomplete }));

    expect(
      await screen.findByText('Incomplete: Database not measured'),
    ).toBeInTheDocument();
    expect(screen.queryByText('$0.00')).toBeNull();
  });

  it('selects the month given in the link and shows the change from the month before', async () => {
    const august = { status: 200, body: measuredCost('2026-08', 20) };
    const { urls } = renderFor(
      withLabel,
      '?month=2026-09',
      routeCosts({ '2026-08': august }),
    );

    expect(await screen.findByText('in September 2026')).toBeInTheDocument();
    expect(
      await screen.findByText('$5.00 more than August 2026'),
    ).toBeInTheDocument();
    expect(urls('month=2026-09')).not.toHaveLength(0);
  });

  it('loads the six-month history only when opened, and switches month from it', async () => {
    const noCost = { status: 404, body: { error: 'sem custo' } };
    const { urls } = renderFor(
      withLabel,
      '',
      routeCosts({ '2026-08': noCost }),
    );

    expect(await screen.findByText('$25.00')).toBeInTheDocument();
    expect(urls('month=2026-06')).toHaveLength(0);

    fireEvent.click(screen.getByRole('button', { name: 'Last 6 months' }));

    expect(
      await screen.findByRole('button', { name: 'June 2026' }),
    ).toBeInTheDocument();
    expect(await screen.findByText('No cost')).toBeInTheDocument();
    expect(urls('month=2026-06')).not.toHaveLength(0);

    fireEvent.click(screen.getByRole('button', { name: 'July 2026' }));
    expect(await screen.findByText('in July 2026')).toBeInTheDocument();
  });

  it('keeps technical details collapsed, then shows the cards its annotations allow', async () => {
    renderFor(entityWith({ [SELECTOR]: 'app=sample-app', [TAGS]: 'Name=a' }));

    const details = screen.getByRole('button', { name: /Technical details/ });
    expect(details).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByText(AWS_TITLE)).toBeNull();

    fireEvent.click(details);

    expect(await screen.findByText(AWS_TITLE)).toBeInTheDocument();
    expect(await screen.findByText(CLUSTER_TITLE)).toBeInTheDocument();
  });

  it.each([
    ['without the cost read permission', { loading: false, allowed: false }],
    ['while the permission is loading', { loading: true, allowed: false }],
  ])('hides the technical details %s', async (_, permission) => {
    mockCostRead = permission;
    const { urls, costClient } = renderFor(
      entityWith({ [SELECTOR]: 'app=sample-app', [TAGS]: 'Name=a' }),
    );

    expect(await screen.findByText('$25.00')).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: /Technical details/ }),
    ).toBeNull();
    expect(costClient.getCatalogEntityDailyCost).not.toHaveBeenCalled();
    expect(urls('allocation/compute')).toHaveLength(0);
  });

  it('shows no month card on a piece of the app, and asks no cost per app', async () => {
    const { urls } = renderFor(
      entityWith({ [SELECTOR]: 'app=sample-app-back' }, 'Component'),
    );

    fireEvent.click(screen.getByRole('button', { name: /Technical details/ }));

    expect(await screen.findByText(CLUSTER_TITLE)).toBeInTheDocument();
    expect(screen.queryByText(/Cost of/)).toBeNull();
    expect(urls('cost-per-app')).toHaveLength(0);
  });
});
