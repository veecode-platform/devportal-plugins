import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { TestApiProvider, mockApis } from '@backstage/test-utils';
import {
  configApiRef,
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
const AWS_TITLE = 'AWS resources of this entity';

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

const CLUSTER_TITLE = 'In-cluster spend · last 7 days';
const CLUSTER_ALLOCATION = {
  name: 'sample-app',
  cpuCost: 1.5,
  ramCost: 2.25,
  totalCost: 3.75,
  efficiency: 0.5,
};

// The in-cluster route answers the allocation; the cost routes answer as routeCosts does.
function routeWithCluster(
  reply: Reply = {
    status: 200,
    body: { window: '7d', allocation: CLUSTER_ALLOCATION },
  },
) {
  const costs = routeCosts();
  return (url: string): Reply =>
    url.includes('/v1/cluster-cost/') ? reply : costs(url);
}

const askedForCluster = (fetchApi: { fetch: jest.Mock }) =>
  fetchApi.fetch.mock.calls.some(([url]) =>
    String(url).includes('/v1/cluster-cost/'),
  );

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

type RenderOptions = {
  search?: string;
  route?: (url: string) => Reply;
  /** aws.costInsights.appEntity in the portal config. */
  appEntity?: { kind?: string; namespace?: string };
};

function renderTab({
  search = '',
  route = routeCosts(),
  appEntity,
}: RenderOptions) {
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
        [
          configApiRef,
          mockApis.config({
            data: appEntity ? { aws: { costInsights: { appEntity } } } : {},
          }),
        ],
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

function renderFor(entity: Entity, options: RenderOptions = {}) {
  mockEntity = entity;
  return renderTab(options);
}

describe('EntityAppCostContent', () => {
  it('shows the month cost and its breakdown when the entity has no AWS tag annotation', async () => {
    const fetchApi = renderFor(entityWith({ [LABEL_SELECTOR]: LABEL }));

    expect(
      await screen.findByRole('heading', { name: 'Cost of sample-app' }),
    ).toBeInTheDocument();
    expect((await screen.findAllByText('$21.50')).length).toBeGreaterThan(0);
    expect(screen.getByText('in November 2026')).toBeInTheDocument();
    // Database 7 and files 0.5.
    expect(
      within(
        screen.getByText('Your data').closest('tr') as HTMLElement,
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

    expect((await screen.findAllByText('$21.50')).length).toBeGreaterThan(0);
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
      await screen.findByText('No comparable data for October 2026'),
    ).toBeInTheDocument();
  });

  it('marks a history month whose total leaves a line out', async () => {
    renderFor(entityWith({ [LABEL_SELECTOR]: LABEL }), {
      route: routeCosts({
        '2026-09': { status: 200, body: withoutDatabase('2026-09') },
      }),
    });

    expect(
      await screen.findByRole('button', {
        name: 'September 2026: $14.50 · Incomplete',
      }),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        '* The total leaves out a line that the month did not measure.',
      ),
    ).toBeInTheDocument();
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

    expect((await screen.findAllByText('$21.50')).length).toBeGreaterThan(0);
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
    expect(await screen.findByText('in November 2026')).toBeInTheDocument();
  });

  it('shows the last six months, the open one included, and moves to the month chosen', async () => {
    renderFor(entityWith({ [LABEL_SELECTOR]: LABEL }));

    expect(await screen.findByText('in November 2026')).toBeInTheDocument();
    expect(
      await screen.findByRole('button', { name: 'December 2026: $21.50' }),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^June 2026/ })).toBeNull();

    fireEvent.click(
      screen.getByRole('button', { name: 'August 2026: $21.50' }),
    );

    expect(await screen.findByText('in August 2026')).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'August 2026: $21.50' }),
    ).toHaveAttribute('aria-current', 'true');
  });

  it('tells a month with no cost, a failed month, and a month with no total apart', async () => {
    renderFor(entityWith({ [LABEL_SELECTOR]: LABEL }), {
      route: routeCosts({
        '2026-08': { status: 404, body: { error: 'no cost' } },
        '2026-07': { status: 500, body: { error: 'failed' } },
        '2026-09': { status: 200, body: incompleteCost('2026-09') },
      }),
    });

    for (const name of [
      'August 2026: No cost',
      'July 2026: Could not load',
      'September 2026: Not measured this month · Incomplete',
    ]) {
      expect(await screen.findByRole('button', { name })).toHaveTextContent(
        '—',
      );
    }
  });

  it('shows the AWS card under the month to a holder of the cost read permission', async () => {
    renderFor(
      entityWith({ [LABEL_SELECTOR]: LABEL, [TAGS]: 'Name=sample-app' }),
    );

    expect(await screen.findByText(AWS_TITLE)).toBeInTheDocument();
    expect(await screen.findByText('Cost of sample-app')).toBeInTheDocument();
  });

  it('shows only the AWS card for an entity with tags and no label selector', async () => {
    renderFor(entityWith({ [TAGS]: 'Name=sample-app' }));

    expect(await screen.findByText(AWS_TITLE)).toBeInTheDocument();
    expect(screen.queryByText('Cost of sample-app')).toBeNull();
  });

  it('shows the not-configured notice once when neither annotation is present', async () => {
    renderFor(entityWith({}));

    expect(await screen.findByTestId('no-annotation-info')).toBeInTheDocument();
    expect(screen.queryByText('Cost of sample-app')).toBeNull();
  });

  it.each([
    ['without the cost read permission', { loading: false, allowed: false }],
    ['while the permission is loading', { loading: true, allowed: false }],
  ])('asks for no AWS cost %s', async (_, permission) => {
    mockCostRead = permission;
    renderFor(
      entityWith({ [LABEL_SELECTOR]: LABEL, [TAGS]: 'Name=sample-app' }),
    );

    expect(await screen.findByText('in November 2026')).toBeInTheDocument();
    expect(screen.queryByText(AWS_TITLE)).toBeNull();
    expect(lastCostClient.getCatalogEntityDailyCost).not.toHaveBeenCalled();
  });

  it('shows the month of an entity of the configured kind and namespace, and none on a System', async () => {
    mockCostRead = { loading: false, allowed: false };
    const appEntity = { kind: 'Component', namespace: 'shop' };
    const component = entityWith({ [LABEL_SELECTOR]: LABEL }, 'Component');
    component.metadata.namespace = 'shop';
    const fetchApi = renderFor(component, { appEntity });

    expect(await screen.findByText('in November 2026')).toBeInTheDocument();
    expect(fetchApi.fetch).toHaveBeenCalledWith(
      `${COST_BASE}/v1/cost-per-app/entity/shop/Component/sample-app?month=2026-11`,
    );

    cleanup();
    renderFor(entityWith({ [LABEL_SELECTOR]: LABEL }), { appEntity });

    expect(
      await screen.findByText(/There is no cost to show for this entity/),
    ).toBeInTheDocument();
  });

  it('says where the cost is on a piece of the app, and asks for none without the cost read permission', async () => {
    mockCostRead = { loading: false, allowed: false };
    const fetchApi = renderFor(
      entityWith({ [LABEL_SELECTOR]: 'app=sample-app-back' }, 'Component'),
    );

    expect(
      await screen.findByText(/There is no cost to show for this entity/),
    ).toBeInTheDocument();
    expect(fetchApi.fetch).not.toHaveBeenCalled();
  });
});

describe('the in-cluster card of the Costs tab', () => {
  const section = (title: string) =>
    screen.getByText(title).closest('section') as HTMLElement;
  const follows = (before: HTMLElement, after: HTMLElement) =>
    Boolean(
      before.compareDocumentPosition(after) & Node.DOCUMENT_POSITION_FOLLOWING,
    );

  it('shows the in-cluster card after the month and the AWS card, to a holder of the cost read permission', async () => {
    const fetchApi = renderFor(
      entityWith({ [LABEL_SELECTOR]: LABEL, [TAGS]: 'Name=sample-app' }),
      { route: routeWithCluster() },
    );

    const cluster = section(CLUSTER_TITLE);
    expect(await within(cluster).findByText('$3.75')).toBeInTheDocument();
    expect(within(cluster).getByText('50%')).toBeInTheDocument();
    const month = screen.getByText('Cost of sample-app');
    const aws = screen.getByText(AWS_TITLE);
    expect(follows(month, aws)).toBe(true);
    expect(follows(aws, screen.getByText(CLUSTER_TITLE))).toBe(true);
    expect(fetchApi.fetch).toHaveBeenCalledWith(
      `${COST_BASE}/v1/cluster-cost/entity/default/System/sample-app`,
    );
  });

  it('shows the in-cluster card of a piece of the app, with no month, and no note that nothing is there', async () => {
    const fetchApi = renderFor(
      entityWith({ [LABEL_SELECTOR]: 'app=sample-app-back' }, 'Component'),
      { route: routeWithCluster() },
    );

    expect(
      await within(section(CLUSTER_TITLE)).findByText('$3.75'),
    ).toBeInTheDocument();
    expect(screen.queryByText('Cost of sample-app')).toBeNull();
    expect(
      screen.queryByText(/There is no cost to show for this entity/),
    ).toBeNull();
    expect(fetchApi.fetch).toHaveBeenCalledWith(
      `${COST_BASE}/v1/cluster-cost/entity/default/Component/sample-app`,
    );
  });

  it('is not asked for an entity without the label selector', async () => {
    const fetchApi = renderFor(entityWith({ [TAGS]: 'Name=sample-app' }), {
      route: routeWithCluster(),
    });

    expect(await screen.findByText(AWS_TITLE)).toBeInTheDocument();
    expect(screen.queryByText(CLUSTER_TITLE)).toBeNull();
    expect(askedForCluster(fetchApi)).toBe(false);
  });

  it('is not shown, and not asked for, without the cost read permission', async () => {
    mockCostRead = { loading: false, allowed: false };
    const fetchApi = renderFor(
      entityWith({ [LABEL_SELECTOR]: LABEL, [TAGS]: 'Name=sample-app' }),
      { route: routeWithCluster() },
    );

    expect(await screen.findByText('in November 2026')).toBeInTheDocument();
    expect(screen.queryByText(CLUSTER_TITLE)).toBeNull();
    expect(askedForCluster(fetchApi)).toBe(false);
  });
});
