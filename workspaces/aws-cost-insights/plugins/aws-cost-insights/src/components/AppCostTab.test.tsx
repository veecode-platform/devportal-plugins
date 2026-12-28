import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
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
import { costInsightsApiRef } from '@backstage-community/plugin-cost-insights';
import { EntityAppCostContent } from './AppCostTab';

const COST_BASE = 'http://localhost:7007/api/cost-insights-aws';
const LABEL_SELECTOR = 'backstage.io/kubernetes-label-selector';
const LABEL = 'app.kubernetes.io/part-of=sample-app';
const TAGS = 'aws.amazon.com/cost-insights-tags';
const AWS_TITLE = 'AWS resources with your tags · Past 30 Days';
const CLUSTER_TITLE = 'In-cluster spend · last 7 days';

type Reply = { status: number; body: unknown };

// The AWS card's client in the last render, to prove it was never asked.
let lastCostClient: { getCatalogEntityDailyCost: jest.Mock };

// The clock is fixed to 3 December 2026, so the open month is December, the
// last closed month is November, and the six history months are June to November.
beforeEach(() => {
  jest.useFakeTimers({
    now: new Date(2026, 11, 3, 12),
    doNotFake: [
      'nextTick',
      'setImmediate',
      'setInterval',
      'setTimeout',
      'clearImmediate',
      'clearInterval',
      'clearTimeout',
      'queueMicrotask',
      'requestAnimationFrame',
      'cancelAnimationFrame',
      'requestIdleCallback',
      'cancelIdleCallback',
      'performance',
      'hrtime',
    ],
  });
});

afterEach(() => {
  jest.useRealTimers();
  jest.clearAllMocks();
});

const MEASURED_LINES = [
  {
    key: 'clusterDirect',
    label: 'Cluster direct',
    source: 'opencost',
    split: 'direct',
    status: 'ok',
    amount: 10,
  },
  {
    key: 'idle',
    label: 'Cluster idle',
    source: 'opencost',
    split: 'weight',
    status: 'ok',
    amount: 4,
  },
  {
    key: 'database',
    label: 'Database',
    source: 'aws-bill',
    split: 'usage',
    status: 'ok',
    amount: 7,
  },
  {
    key: 'files',
    label: 'Files',
    source: 'aws-bill',
    split: 'usage',
    status: 'ok',
    amount: 0.5,
  },
];

// Cluster 10 + idle 4 + database 7 + files 0.5.
function measuredCost(month: string, total = 21.5) {
  return {
    app: 'sample-app',
    month,
    currency: 'USD',
    lines: MEASURED_LINES,
    databaseAndFiles: 7.5,
    total,
  };
}

function incompleteCost(month: string) {
  return {
    ...measuredCost(month),
    lines: MEASURED_LINES.map(line =>
      line.key === 'database'
        ? { ...line, status: 'unavailable', amount: null }
        : line,
    ),
    databaseAndFiles: null,
    total: null,
  };
}

// The backend's answer when the month has no database measurement: the total
// holds the other lines.
function withoutDatabase(month: string) {
  return { ...incompleteCost(month), total: 14.5 };
}

// Answers by the month in the URL; any month not overridden is measured.
function routeCosts(overrides: Record<string, Reply> = {}) {
  return (url: string): Reply => {
    if (url.includes('allocation/compute')) {
      return { status: 200, body: { data: [{}] } };
    }
    const month = /month=(\d{4}-\d{2})/.exec(url)?.[1] ?? '';
    return overrides[month] ?? { status: 200, body: measuredCost(month) };
  };
}

const sampleAwsCost = {
  id: 'sample-app',
  aggregation: [{ date: '2026-11-01', amount: 20 }],
  groupedCosts: {
    service: [
      {
        id: 'AmazonEC2',
        aggregation: [{ date: '2026-11-01', amount: 20 }],
      },
    ],
  },
};

// The app's System by default, as the platform registers a business app.
function entityWith(
  annotations: Record<string, string>,
  kind = 'System',
): Entity {
  return {
    apiVersion: 'backstage.io/v1alpha1',
    kind,
    metadata: { name: 'sample-app', annotations },
  };
}

const mockErrorApi = {
  post: jest.fn(),
  error$: jest.fn(),
} as unknown as ErrorApi;

const mockDiscoveryApi = {
  getBaseUrl: jest.fn().mockResolvedValue(COST_BASE),
} as unknown as DiscoveryApi;

function renderTab({
  search = '',
  route = routeCosts(),
}: {
  search?: string;
  route?: (url: string) => Reply;
}) {
  const fetchApi = {
    fetch: jest.fn(async (url: string) => {
      const reply = route(url);
      return {
        ok: reply.status < 400,
        status: reply.status,
        statusText: '',
        json: async () => reply.body,
      };
    }),
  };
  const costClient = {
    getCatalogEntityDailyCost: jest.fn().mockResolvedValue(sampleAwsCost),
  };
  lastCostClient = costClient;

  render(
    <TestApiProvider
      apis={[
        [translationApiRef, mockApis.translation()],
        [errorApiRef, mockErrorApi],
        [discoveryApiRef, mockDiscoveryApi],
        [fetchApiRef, fetchApi as unknown as FetchApi],
        [costInsightsApiRef, costClient as any],
      ]}
    >
      <MemoryRouter
        initialEntries={[
          `/catalog/default/component/sample-app/costs${search}`,
        ]}
      >
        <EntityAppCostContent />
      </MemoryRouter>
    </TestApiProvider>,
  );

  return fetchApi;
}

// Read by the mocked catalog hook, so each test chooses its own entity.
let mockEntity: Entity;

jest.mock('@backstage/plugin-catalog-react', () => ({
  useEntity: () => ({ entity: mockEntity }),
}));

// The cost read permission as the tab sees it; finops by default.
let mockCostRead: { loading: boolean; allowed: boolean };

jest.mock('@backstage/plugin-permission-react', () => ({
  usePermission: () => mockCostRead,
}));

beforeEach(() => {
  mockCostRead = { loading: false, allowed: true };
});

function renderFor(
  entity: Entity,
  options: { search?: string; route?: (url: string) => Reply } = {},
) {
  mockEntity = entity;
  return renderTab(options);
}

describe('EntityAppCostContent', () => {
  it('shows the month cost and its breakdown when the entity has no AWS tag annotation', async () => {
    const fetchApi = renderFor(entityWith({ [LABEL_SELECTOR]: LABEL }));

    expect(
      await screen.findByRole('heading', { name: 'Cost of sample-app' }),
    ).toBeInTheDocument();
    expect(await screen.findByText('$21.50')).toBeInTheDocument();
    expect(screen.getByText('in November 2026')).toBeInTheDocument();
    expect(
      within(
        screen.getByText(/Database \+ files/).parentElement as HTMLElement,
      ).getByText('$7.50'),
    ).toBeInTheDocument();
    expect(screen.getByText('Your app in the cluster')).toBeInTheDocument();
    expect(screen.getByText('$10.00')).toBeInTheDocument();
    expect(screen.queryByText(AWS_TITLE)).toBeNull();
    expect(fetchApi.fetch).toHaveBeenCalledWith(
      `${COST_BASE}/v1/cost-per-app/entity/default/System/sample-app?month=2026-11`,
    );
  });

  it('says the platform costs are in the admin view, and shows the owner no platform or shared line', async () => {
    renderFor(entityWith({ [LABEL_SELECTOR]: LABEL }));

    expect(await screen.findByText('$21.50')).toBeInTheDocument();
    expect(
      screen.getByText(
        'Platform costs (platform services and shared AWS) are kept in their own line in the admin view, not in your app’s cost.',
      ),
    ).toBeInTheDocument();
    expect(screen.queryByText('Shared platform')).toBeNull();
    expect(
      screen.queryByText(/^Your share of (platform|shared AWS)/),
    ).toBeNull();
  });

  it('shows the change from the previous month in dollars', async () => {
    renderFor(entityWith({ [LABEL_SELECTOR]: LABEL }), {
      route: routeCosts({
        '2026-10': { status: 200, body: measuredCost('2026-10', 20) },
      }),
    });

    expect(
      await screen.findByText('$1.50 more than October 2026'),
    ).toBeInTheDocument();
  });

  it('names the unmeasured line when the total is incomplete, and shows no zero', async () => {
    renderFor(entityWith({ [LABEL_SELECTOR]: LABEL }), {
      route: routeCosts({
        '2026-11': { status: 200, body: incompleteCost('2026-11') },
      }),
    });

    expect(
      await screen.findByText('Incomplete: Database not measured'),
    ).toBeInTheDocument();
    expect(
      screen.getAllByRole('button', { name: 'Not measured this month' }).length,
    ).toBeGreaterThan(0);
    expect(screen.queryByText('$0.00')).toBeNull();
  });

  it('shows the total without an unmeasured database, says so, and does not compare it with a full month', async () => {
    renderFor(entityWith({ [LABEL_SELECTOR]: LABEL }), {
      route: routeCosts({
        '2026-11': { status: 200, body: withoutDatabase('2026-11') },
      }),
    });

    expect(
      await screen.findByText(
        'Not measured this month: Database. The total leaves that cost out.',
      ),
    ).toBeInTheDocument();
    expect(screen.getAllByText('$14.50').length).toBeGreaterThan(0);
    expect(screen.queryByText(/^Incomplete:/)).toBeNull();
    expect(
      await screen.findByText('No data for October 2026 to compare'),
    ).toBeInTheDocument();
  });

  it('marks a history month whose total leaves a line out', async () => {
    renderFor(entityWith({ [LABEL_SELECTOR]: LABEL }), {
      route: routeCosts({
        '2026-09': { status: 200, body: withoutDatabase('2026-09') },
      }),
    });

    fireEvent.click(
      await screen.findByRole('button', { name: 'Last 6 months' }),
    );

    const mark = await screen.findByText('Incomplete');
    expect(mark.closest('tr')).toHaveTextContent('$14.50');
  });

  it('says there is no cost when the month answers not found', async () => {
    renderFor(entityWith({ [LABEL_SELECTOR]: LABEL }), {
      route: routeCosts({
        '2026-11': {
          status: 404,
          body: { error: 'no cost recorded for the app in the month' },
        },
      }),
    });

    expect(
      await screen.findByText(
        'No cost recorded for sample-app in November 2026.',
      ),
    ).toBeInTheDocument();
  });

  it('names the failing source, and Try again asks for the month once more', async () => {
    let attempts = 0;
    const route = (url: string): Reply => {
      if (url.includes('month=2026-11')) {
        attempts += 1;
        if (attempts === 1) {
          return {
            status: 502,
            body: { error: 'source unavailable', source: 'aws-bill' },
          };
        }
      }
      return routeCosts()(url);
    };
    const fetchApi = renderFor(entityWith({ [LABEL_SELECTOR]: LABEL }), {
      route,
    });

    expect(
      await screen.findByText('Could not read the AWS bill for this month.'),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));

    expect(await screen.findByText('$21.50')).toBeInTheDocument();
    const november = fetchApi.fetch.mock.calls.filter(([url]) =>
      String(url).includes('month=2026-11'),
    );
    expect(november).toHaveLength(2);
  });

  it('selects the month given in the link', async () => {
    const fetchApi = renderFor(entityWith({ [LABEL_SELECTOR]: LABEL }), {
      search: '?month=2026-09',
    });

    expect(await screen.findByText('in September 2026')).toBeInTheDocument();
    expect(fetchApi.fetch).toHaveBeenCalledWith(
      expect.stringContaining('month=2026-09'),
    );
  });

  it('shows the default month and a note when the link asks for a month it does not offer', async () => {
    renderFor(entityWith({ [LABEL_SELECTOR]: LABEL }), {
      search: '?month=2025-01',
    });

    expect(
      await screen.findByText(
        'The link asks for "2025-01", which this page does not offer. Showing November 2026.',
      ),
    ).toBeInTheDocument();
    expect(screen.getByText('in November 2026')).toBeInTheDocument();
  });

  it('loads the six-month history only when it is opened', async () => {
    const fetchApi = renderFor(entityWith({ [LABEL_SELECTOR]: LABEL }));

    expect(await screen.findByText('$21.50')).toBeInTheDocument();
    const before = fetchApi.fetch.mock.calls.map(([url]) => String(url));
    expect(before.some(url => url.includes('month=2026-06'))).toBe(false);

    fireEvent.click(screen.getByRole('button', { name: 'Last 6 months' }));

    expect(
      await screen.findByRole('button', { name: 'June 2026' }),
    ).toBeInTheDocument();
    expect(
      fetchApi.fetch.mock.calls.some(([url]) =>
        String(url).includes('month=2026-06'),
      ),
    ).toBe(true);

    fireEvent.click(screen.getByRole('button', { name: 'August 2026' }));

    expect(await screen.findByText('in August 2026')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'This month' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  });

  it('marks a month with no cost, a failed month, and an incomplete month in the history', async () => {
    renderFor(entityWith({ [LABEL_SELECTOR]: LABEL }), {
      route: routeCosts({
        '2026-08': { status: 404, body: { error: 'no cost' } },
        '2026-07': { status: 500, body: { error: 'failed' } },
        '2026-09': { status: 200, body: incompleteCost('2026-09') },
      }),
    });

    fireEvent.click(
      await screen.findByRole('button', { name: 'Last 6 months' }),
    );

    expect(await screen.findByText('No cost')).toBeInTheDocument();
    expect(await screen.findByText('Could not load')).toBeInTheDocument();
    expect(await screen.findByText('Incomplete')).toBeInTheDocument();
  });

  it('keeps technical details collapsed, then shows the cards its annotations allow', async () => {
    renderFor(
      entityWith({ [LABEL_SELECTOR]: LABEL, [TAGS]: 'Name=sample-app' }),
    );

    const details = screen.getByRole('button', { name: /Technical details/ });
    expect(details).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByText(AWS_TITLE)).toBeNull();

    fireEvent.click(details);

    expect(await screen.findByText(AWS_TITLE)).toBeInTheDocument();
    expect(await screen.findByText(CLUSTER_TITLE)).toBeInTheDocument();
  });

  it('shows only the AWS card, and no month card, for an entity with tags and no label selector', async () => {
    renderFor(entityWith({ [TAGS]: 'Name=sample-app' }));

    expect(screen.queryByText('Cost of sample-app')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /Technical details/ }));

    expect(await screen.findByText(AWS_TITLE)).toBeInTheDocument();
    expect(screen.queryByText(CLUSTER_TITLE)).toBeNull();
  });

  it('shows the not-configured notice once when neither annotation is present', async () => {
    renderFor(entityWith({}));

    expect(await screen.findByTestId('no-annotation-info')).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: /Technical details/ }),
    ).toBeNull();
    expect(screen.queryByText('Cost of sample-app')).toBeNull();
  });

  it.each([
    ['without the cost read permission', { loading: false, allowed: false }],
    ['while the permission is loading', { loading: true, allowed: false }],
  ])('hides the technical details %s', async (_, permission) => {
    mockCostRead = permission;
    const fetchApi = renderFor(
      entityWith({ [LABEL_SELECTOR]: LABEL, [TAGS]: 'Name=sample-app' }),
    );

    expect(await screen.findByText('$21.50')).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: /Technical details/ }),
    ).toBeNull();
    expect(screen.queryByText(AWS_TITLE)).toBeNull();
    expect(screen.queryByText(CLUSTER_TITLE)).toBeNull();
    expect(lastCostClient.getCatalogEntityDailyCost).not.toHaveBeenCalled();
    expect(
      fetchApi.fetch.mock.calls.some(([url]) =>
        String(url).includes('allocation/compute'),
      ),
    ).toBe(false);
  });

  it('shows no month card on a piece of the app, and asks no cost per app', async () => {
    const fetchApi = renderFor(
      entityWith({ [LABEL_SELECTOR]: 'app=sample-app-back' }, 'Component'),
    );

    fireEvent.click(screen.getByRole('button', { name: /Technical details/ }));

    expect(await screen.findByText(CLUSTER_TITLE)).toBeInTheDocument();
    expect(screen.queryByText(/Cost of/)).toBeNull();
    expect(
      fetchApi.fetch.mock.calls.some(([url]) =>
        String(url).includes('cost-per-app'),
      ),
    ).toBe(false);
  });
});
