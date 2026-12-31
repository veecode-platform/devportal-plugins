import { ReactNode } from 'react';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import {
  renderInTestApp,
  TestApiProvider,
  mockApis,
} from '@backstage/test-utils';
import {
  configApiRef,
  discoveryApiRef,
  fetchApiRef,
  identityApiRef,
} from '@backstage/core-plugin-api';
import { translationApiRef } from '@backstage/core-plugin-api/alpha';
import { catalogApiRef } from '@backstage/plugin-catalog-react';
import { costInsightsApiRef } from '@backstage-community/plugin-cost-insights';
import { CostPerAppTable, DatabaseServer } from '../api/CostPerAppClient';
import { CleanCostInsightsPage } from './CleanCostInsightsPage';
import { app, ok, table, unavailable } from './adminCost/tableFixtures';

// Recharts measures its box, which has no size here, so the charts are checked
// by the days they are given.
jest.mock('./awsBill/DailyChart', () => ({
  DailyChart: ({
    days,
  }: {
    days: Array<{ date: string; amount: number }>;
  }): ReactNode => (
    <div data-testid="daily-chart">
      {days.map(day => `${day.date}=${day.amount}`).join(' ')}
    </div>
  ),
}));

// December 2026 is open, and November 2026 is the last closed month.
const TODAY = new Date('2026-12-03T12:00:00Z');

const SERVER: DatabaseServer = {
  instanceCost: 10,
  dataCost: 2,
  usedByApps: 1,
  usedByOther: 0,
  unused: 9,
  unusedShare: 0.9,
  vcpus: 2,
  idleRule: 'platform',
  totalSizeBytes: 0,
};

// Totals: app-a 17.5, app-b 58.5, app-c 25, so the apps add up to 101.
const ROWS = [
  app('app-a', { clusterDirect: 10, database: 7, files: 0.5 }),
  app('app-b', { clusterDirect: 30, idle: 10, database: 17, files: 1.5 }),
  app('app-c', { clusterDirect: 5, database: 19, files: 1 }),
];
const NOVEMBER = table('2026-11', 120, ROWS, 12, {
  databaseServer: SERVER,
  cluster: {
    machines: 40,
    controlPlane: 20,
    usage: {
      apps: 0.1,
      platform: 0.3,
      other: 0,
      idle: 0.6,
      platformNamespaces: [{ namespace: 'observability', share: 0.3 }],
    },
  },
});
const OCTOBER = table(
  '2026-10',
  100,
  [app('app-a', { clusterDirect: 5, database: 10 })],
  78,
);
const BILL = {
  days: [
    { date: '2026-11-01', services: { Tax: 40, RDS: 2 } },
    { date: '2026-11-02', services: { RDS: 3, 'Amazon Route 53': 1 } },
  ],
};

type Reply = { status: number; body: unknown };
const reply = (body: unknown): Reply => ({ status: 200, body });

const MONTHS: Record<string, Reply> = {
  '2026-11': reply(NOVEMBER),
  '2026-10': reply(OCTOBER),
};

// Yesterday's spend of the cluster, which the cluster tab shows whatever the month.
const YESTERDAY = reply({
  window: 'yesterday',
  spend: 4.25,
  efficiency: 0.333,
});

function costClient(overrides: Record<string, unknown> = {}) {
  return {
    getUserGroups: jest.fn().mockResolvedValue([]),
    getGroupProjects: jest.fn().mockResolvedValue([]),
    getGroupDailyCost: jest.fn(),
    getProjectDailyCost: jest.fn(),
    getOrgDailyCost: jest.fn(),
    ...overrides,
  };
}

// The answer for the route the page asks; a month with no answer is not found.
function replyFor(
  url: URL,
  routes: {
    bill: Reply;
    months: Record<string, Reply>;
    yesterday: Reply;
  },
): Reply {
  if (url.pathname.endsWith('/cluster-cost/yesterday')) return routes.yesterday;
  if (url.pathname.endsWith('/bill')) return routes.bill;
  return (
    routes.months[url.searchParams.get('month') ?? ''] ?? {
      status: 404,
      body: { error: 'no data' },
    }
  );
}

async function renderPage({
  path = '/',
  months = MONTHS,
  bill = reply(BILL),
  yesterday = YESTERDAY,
  client = costClient(),
  getEntitiesByRefs = jest.fn().mockResolvedValue({ items: [] }),
  config = {},
}: {
  path?: string;
  months?: Record<string, Reply>;
  bill?: Reply;
  yesterday?: Reply;
  client?: ReturnType<typeof costClient>;
  getEntitiesByRefs?: jest.Mock;
  config?: NonNullable<Parameters<typeof mockApis.config>[0]>['data'];
} = {}) {
  const fetch = jest.fn(async (address: string) => {
    const { status, body } = replyFor(new URL(address), {
      bill,
      months,
      yesterday,
    });
    return {
      ok: status < 400,
      status,
      statusText: '',
      json: async () => body,
    };
  });
  await renderInTestApp(
    <TestApiProvider
      apis={[
        [translationApiRef, mockApis.translation()],
        [configApiRef, mockApis.config({ data: config })],
        [
          discoveryApiRef,
          { getBaseUrl: async () => 'http://localhost/api/cost' },
        ],
        [fetchApiRef, { fetch } as any],
        [
          identityApiRef,
          {
            getBackstageIdentity: async () => ({
              type: 'user',
              userEntityRef: 'user:default/example',
              ownershipEntityRefs: [],
            }),
          } as any,
        ],
        [catalogApiRef, { getEntitiesByRefs } as any],
        [costInsightsApiRef, client as any],
      ]}
    >
      <CleanCostInsightsPage today={TODAY} />
    </TestApiProvider>,
    { routeEntries: [path] },
  );
  const requests = () => fetch.mock.calls.map(([address]) => String(address));
  return { requests, client, getEntitiesByRefs };
}

const card = (name: string | RegExp) =>
  screen.getByRole('heading', { name, level: 2 }).closest('section')!;

const appRows = () =>
  within(screen.getByRole('table', { name: 'Cost per application' }))
    .getAllByRole('button', { pressed: undefined })
    .filter(button => button.hasAttribute('aria-pressed'))
    .map(button => button.textContent);

describe('overview', () => {
  it('splits the bill of the last closed month into parts that add up to it', async () => {
    await renderPage();

    const bill = within(card('AWS bill for November 2026'));
    expect(await bill.findByText('$120.00')).toBeInTheDocument();
    // 101 for the apps, 7 for the platform, 9 idle and 3 of the 12 unassigned.
    ['$101.00', '$7.00', '$9.00', '$3.00'].forEach(amount =>
      expect(bill.getByText(amount)).toBeInTheDocument(),
    );
    expect(bill.getByText('84.2%')).toBeInTheDocument();
    expect(
      await bill.findByText('$20.00 more than October 2026'),
    ).toBeInTheDocument();
  });

  it('shows the money of the cluster and the database, and how much of each was used', async () => {
    await renderPage();

    const cluster = within(card('Cluster'));
    expect(await cluster.findByText('$60.00')).toBeInTheDocument();
    expect(cluster.getByText('Applications 10%')).toBeInTheDocument();
    expect(cluster.getByText('Idle 60%')).toBeInTheDocument();
    expect(cluster.getByText('$36.00')).toBeInTheDocument();
    const database = within(card('Shared database'));
    expect(database.getByText('$12.00')).toBeInTheDocument();
    expect(database.getByText('Idle 90%')).toBeInTheDocument();
    expect(database.getByText('$9.00')).toBeInTheDocument();
  });

  it('draws the month by day without the taxes, and says how much they are', async () => {
    const { requests } = await renderPage();

    expect(await screen.findByTestId('daily-chart')).toHaveTextContent(
      '2026-11-01=2 2026-11-02=4',
    );
    expect(
      screen.getByText(
        '$3.00 a day on average. The chart leaves out $40.00 of taxes.',
      ),
    ).toBeInTheDocument();
    expect(requests()).toContain(
      'http://localhost/api/cost/v1/cost-per-app/bill?from=2026-11-01&to=2026-12-01',
    );
  });

  it('shows six months, one failing alone, and moves the page to the month chosen', async () => {
    const { requests } = await renderPage();

    const history = within(card('Last 6 months'));
    expect(
      await history.findByRole('button', { name: 'November 2026: $120.00' }),
    ).toHaveAttribute('aria-current', 'true');
    expect(
      await history.findByRole('button', {
        name: 'August 2026: Could not load',
      }),
    ).toBeInTheDocument();

    fireEvent.click(
      history.getByRole('button', { name: 'October 2026: $100.00' }),
    );

    expect(
      await screen.findByRole('heading', { name: 'AWS bill for October 2026' }),
    ).toBeInTheDocument();
    const tables = requests().filter(url => url.includes('cost-per-app?'));
    expect(tables).toHaveLength(new Set(tables).size);
  });

  it('opens an app of the list in the applications tab', async () => {
    await renderPage();

    fireEvent.click(await screen.findByRole('button', { name: 'app-c' }));

    expect(
      await screen.findByRole('heading', { name: 'app-c', level: 2 }),
    ).toBeInTheDocument();
  });

  it('works with a backend that sends no platform and no cluster', async () => {
    await renderPage({
      months: {
        '2026-11': reply({
          ...NOVEMBER,
          platform: undefined,
          cluster: undefined,
        }),
      },
    });

    const bill = within(card('AWS bill for November 2026'));
    expect(await bill.findByText('$101.00')).toBeInTheDocument();
    expect(bill.queryByText('Platform')).toBeNull();
    expect(
      within(card('Cluster')).getByText(
        'The use of the cluster was not measured this month.',
      ),
    ).toBeInTheDocument();
  });

  it('says once that the month failed, never shows a zero for it, and asks again', async () => {
    const months: Record<string, Reply> = {
      '2026-11': { status: 500, body: { error: 'boom' } },
    };
    await renderPage({ months });

    expect(
      await screen.findByText('Could not load the cost per application: boom'),
    ).toBeInTheDocument();
    expect(screen.queryByText('$0.00')).toBeNull();

    months['2026-11'] = reply(NOVEMBER);
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));

    expect(await screen.findByText('$101.00')).toBeInTheDocument();
  });
});

describe('applications', () => {
  const path = '/?tab=apps';

  it('lists the apps by total, and by another column when its header is chosen', async () => {
    await renderPage({ path });

    await screen.findByRole('table', { name: 'Cost per application' });
    expect(appRows()).toEqual(['app-b', 'app-c', 'app-a']);

    fireEvent.click(screen.getByRole('button', { name: 'Database' }));

    expect(appRows()).toEqual(['app-c', 'app-b', 'app-a']);
  });

  it('shows every line of the app chosen, its share, its change, and the way to its own tab', async () => {
    await renderPage({ path });

    fireEvent.click(await screen.findByRole('button', { name: 'app-a' }));

    const detail = within(card('app-a'));
    expect(detail.getByText('$17.50')).toBeInTheDocument();
    expect(detail.getByText('14.6% of the bill')).toBeInTheDocument();
    expect(
      await detail.findByText('$2.50 more than October 2026'),
    ).toBeInTheDocument();
    expect(detail.getByText('Used by the app')).toBeInTheDocument();
    expect(
      detail.getByRole('link', { name: 'Open the cost tab of the app' }),
    ).toHaveAttribute(
      'href',
      '/catalog/default/system/app-a/costs?month=2026-11',
    );
  });

  it('links the app to the entity of the configured kind and namespace', async () => {
    await renderPage({
      path,
      config: {
        aws: {
          costInsights: { appEntity: { kind: 'Component', namespace: 'shop' } },
        },
      },
    });

    expect(
      await screen.findByRole('link', { name: 'Open the cost tab of the app' }),
    ).toHaveAttribute(
      'href',
      expect.stringMatching(/^\/catalog\/shop\/component\/app-\w\/costs\?/),
    );
  });

  it('has nothing to compare for an app that had no cost the month before', async () => {
    await renderPage({ path: `${path}&app=app-b` });

    expect(
      await screen.findByText('No comparable data for October 2026'),
    ).toBeInTheDocument();
  });

  it('keeps the platform and what is unassigned under the apps, with the reason', async () => {
    await renderPage({ path });

    const list = await screen.findByRole('table', {
      name: 'Cost per application',
    });
    const cellsOf = (name: string) =>
      within(within(list).getByText(name).closest('tr')!)
        .getAllByRole('cell')
        .slice(1)
        .map(cell => cell.textContent);
    // The platform has no database or files figure.
    expect(cellsOf('Platform')).toEqual(['$5.00', '', '', '$7.00']);
    expect(cellsOf('Unassigned')).toEqual(['', '$0.00', '$0.00', '$12.00']);
    expect(
      screen.getByText(/^\$12\.00 of the bill is not matched/),
    ).toBeInTheDocument();
  });

  it('makes the unassigned note the Unassigned total, also with a database part', async () => {
    await renderPage({
      path,
      months: {
        ...MONTHS,
        '2026-11': reply(
          table('2026-11', 120, ROWS, 12, { unassignedLines: { database: 9 } }),
        ),
      },
    });

    const row = (await screen.findByText('Unassigned')).closest('tr')!;
    expect(row).toHaveTextContent('$9.00');
    expect(row).toHaveTextContent('$12.00');
    expect(
      screen.getByText(/^\$12\.00 of the bill is not matched/),
    ).toBeInTheDocument();
  });

  describe('with more apps than the list shows', () => {
    const many = Array.from({ length: 12 }, (_, index) =>
      app(`app-${String(index + 1).padStart(2, '0')}`, {
        clusterDirect: 12 - index,
      }),
    );
    const months = { '2026-11': reply(table('2026-11', 120, many, 35)) };

    it('folds the smallest into one row with their sum, and opens them', async () => {
      await renderPage({ path, months });

      const rest = await screen.findByRole('button', { name: 'Other 4' });
      expect(appRows()).toHaveLength(8);
      expect(screen.getByText('8 of 12 apps')).toBeInTheDocument();
      // 4 + 3 + 2 + 1, in the cluster and in the total.
      expect(within(rest.closest('tr')!).getAllByText('$10.00')).toHaveLength(
        2,
      );

      fireEvent.click(rest);
      expect(appRows()).toHaveLength(12);

      fireEvent.click(screen.getByRole('button', { name: 'Show fewer' }));
      expect(appRows()).toHaveLength(8);
    });

    it('finds an app of the folded ones, and offers to clear a search with no match', async () => {
      await renderPage({ path, months });

      const search = await screen.findByLabelText('Filter application...');
      fireEvent.change(search, { target: { value: 'app-12' } });
      expect(appRows()).toEqual(['app-12']);

      fireEvent.change(search, { target: { value: 'zzz' } });
      expect(screen.getByText('No apps match “zzz”')).toBeInTheDocument();
      fireEvent.click(screen.getByRole('button', { name: 'Clear search' }));
      expect(appRows()).toHaveLength(8);
    });

    it('opens the folded apps when the address asks for one of them', async () => {
      await renderPage({ path: `${path}&app=app-12`, months });

      expect(
        await screen.findByRole('button', { name: 'app-12', pressed: true }),
      ).toBeInTheDocument();
    });
  });

  it('warns once about apps with an unmeasured line, puts them last, and never shows them as zero', async () => {
    const rows = [app('app-e', { clusterDirect: null, database: 30 }), ...ROWS];
    await renderPage({
      path,
      months: { '2026-11': reply(table('2026-11', 150, rows, 42)) },
    });

    expect(
      await screen.findByText('1 app has unmeasured lines this month.'),
    ).toBeInTheDocument();
    expect(appRows()).toEqual(['app-b', 'app-c', 'app-a', 'app-e']);
    const row = screen.getByRole('button', { name: 'app-e' }).closest('tr')!;
    expect(
      within(row).getAllByRole('button', { name: 'Not measured this month' }),
    ).toHaveLength(2);
  });

  it('names the lines a month did not measure, and compares no app with a full month', async () => {
    const clusterOnly = {
      ...app('app-a', { clusterDirect: 10, database: null, files: null }),
      total: 10,
    };
    await renderPage({
      path,
      months: {
        ...MONTHS,
        '2026-11': reply(
          table('2026-11', 120, [clusterOnly], 103, {
            unassignedLines: { database: null, files: null },
          }),
        ),
      },
    });

    expect(
      await screen.findByText(
        'Not measured this month: Database, Files. The application totals leave that cost out, and it stays in Unassigned.',
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/lines not measured this month: Database, Files/),
    ).toBeInTheDocument();
    expect(screen.queryByText(/unmeasured lines this month/)).toBeNull();
    expect(
      await screen.findByText('No comparable data for October 2026'),
    ).toBeInTheDocument();
  });

  it('says how many days were measured when some are missing', async () => {
    await renderPage({
      path,
      months: {
        '2026-11': reply({
          ...NOVEMBER,
          coverage: {
            periodDays: 30,
            clusterDays: 20,
            databaseDays: 5,
            filesDays: 0,
          },
        }),
      },
    });

    expect(
      await screen.findByText(
        'Days measured out of the 30 of the period: cluster 20, database 5, files 0.',
      ),
    ).toBeInTheDocument();
  });

  it('names a setting that has no value, and the lines that need it', async () => {
    await renderPage({
      path,
      months: {
        '2026-11': reply({
          ...NOVEMBER,
          missingSettings: [
            {
              setting: 'aws.costInsights.thanos.baseUrl',
              lines: ['cluster', 'database', 'files'],
            },
          ],
        }),
      },
    });

    expect(
      await screen.findByText(
        'The setting aws.costInsights.thanos.baseUrl has no value. Lines that need it: Cluster, Database, Files.',
      ),
    ).toBeInTheDocument();
  });

  it('states what is unassigned when the estimate exceeds the bill, and says why', async () => {
    await renderPage({
      path,
      months: { '2026-11': reply(table('2026-11', 104.8, ROWS, -3.2)) },
    });

    const label = await screen.findByText('Unassigned');
    expect(label.closest('tr')).toHaveTextContent('-$3.20');
    expect(
      screen.getByText(
        'The cost of the apps and of the platform exceeds the bill by $3.20.',
      ),
    ).toBeInTheDocument();
    expect(screen.queryByText(/NaN/)).toBeNull();
  });

  it('states what is unassigned, with a dash, when the month cannot be split', async () => {
    await renderPage({
      path,
      months: {
        '2026-11': reply(
          table('2026-11', 150, ROWS, null, {
            platform: { services: unavailable, sharedAws: ok(2), total: null },
          }),
        ),
      },
    });

    const label = await screen.findByText('Unassigned');
    expect(label.closest('tr')).toHaveTextContent('—');
    expect(screen.queryByText(/NaN/)).toBeNull();
  });

  it('explains a month with no app', async () => {
    await renderPage({
      path,
      months: {
        '2026-11': reply(table('2026-11', 40, [], 33) as CostPerAppTable),
      },
    });

    expect(
      await screen.findByText('No application cost recorded in November 2026.'),
    ).toBeInTheDocument();
  });
});

describe('AWS bill', () => {
  const path = '/?tab=bill';
  const FINOPS = { id: 'group:default/finops', name: 'FinOps' };
  const DAILY = {
    id: 'x',
    aggregation: [{ date: '2026-11-01', amount: 8 }],
    groupedCosts: {
      service: [{ id: 'S3', aggregation: [{ date: '2026-11-01', amount: 8 }] }],
    },
  };
  const annotated = jest.fn().mockResolvedValue({
    items: [
      {
        metadata: {
          annotations: { 'aws.amazon.com/cost-insights-tags': 'Team=finops' },
        },
      },
    ],
  });

  const choose = async (label: RegExp | string, option: string) => {
    fireEvent.mouseDown(await screen.findByLabelText(label));
    fireEvent.click(await screen.findByRole('option', { name: option }));
  };

  it('shows the total and every service of the month, taxes included, and asks for no table', async () => {
    const { requests } = await renderPage({ path });

    expect(await screen.findByText('$46.00')).toBeInTheDocument();
    const services = within(card('By service'));
    expect(services.getAllByRole('row').map(row => row.textContent)).toEqual([
      'Taxes$40.00',
      'RDS$5.00',
      'Route 53$1.00',
    ]);
    expect(requests().some(url => url.includes('cost-per-app?'))).toBe(false);
  });

  it('asks for the last days from the period list', async () => {
    const { requests } = await renderPage({ path });

    await choose(/Period/, 'Past 90 Days');

    await waitFor(() =>
      expect(requests()).toContain(
        'http://localhost/api/cost/v1/cost-per-app/bill?from=2026-09-04&to=2026-12-03',
      ),
    );
  });

  it('asks for the group, by its whole entity ref, when the group has a cost of its own', async () => {
    const client = costClient({
      getUserGroups: jest.fn().mockResolvedValue([FINOPS]),
      getGroupDailyCost: jest.fn().mockResolvedValue(DAILY),
    });
    await renderPage({ path, client, getEntitiesByRefs: annotated });

    await choose(/Account/, 'Group FinOps (tags)');

    expect(await screen.findByText('$8.00', { selector: 'p *' })).toBeVisible();
    // The id is already a full ref; prefixing it again matched no group.
    expect(annotated).toHaveBeenCalledWith({
      entityRefs: ['group:default/finops'],
      fields: ['metadata.annotations'],
    });
    expect(client.getGroupDailyCost).toHaveBeenCalledWith(
      'group:default/finops',
      'R30/P1D/2026-12-01',
    );
  });

  it('offers no list when the user has no such group and there is one account', async () => {
    const client = costClient({
      getUserGroups: jest.fn().mockResolvedValue([FINOPS]),
    });
    await renderPage({
      path,
      client,
      getEntitiesByRefs: jest
        .fn()
        .mockResolvedValue({ items: [{ metadata: { annotations: {} } }] }),
    });

    expect(await screen.findByText('$46.00')).toBeInTheDocument();
    expect(screen.queryByLabelText(/Account/)).toBeNull();
  });

  it.each([
    ['dev (111111111111)', 'getProjectDailyCost', ['111111111111']],
    ['Organization (all accounts)', 'getOrgDailyCost', []],
  ] as const)(
    'asks for %s with the same period',
    async (option, method, args) => {
      const client = costClient({
        getGroupProjects: jest
          .fn()
          .mockResolvedValue([{ id: '111111111111', name: 'dev' }]),
        [method]: jest.fn().mockResolvedValue(DAILY),
      });
      await renderPage({ path, client });

      await choose(/Account/, option);

      await waitFor(() =>
        expect(client[method]).toHaveBeenCalledWith(
          ...args,
          'R30/P1D/2026-12-01',
        ),
      );
    },
  );

  it('names the bill as what failed, with a way to try again', async () => {
    await renderPage({
      path,
      bill: { status: 502, body: { error: 'down', source: 'aws-bill' } },
    });

    expect(
      await screen.findByText('Could not load the bill: down'),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Try again' }),
    ).toBeInTheDocument();
  });

  it('says when the period has no cost', async () => {
    await renderPage({ path, bill: reply({ days: [] }) });

    expect(
      await screen.findByText('No cost in this period.'),
    ).toBeInTheDocument();
  });
});

describe('cluster and database', () => {
  const path = '/?tab=infrastructure';
  const YESTERDAY_TITLE = 'In-cluster spend yesterday';

  it('shows yesterday’s spend and efficiency as the last card of the tab', async () => {
    const { requests } = await renderPage({ path });

    const yesterday = card(YESTERDAY_TITLE);
    expect(await within(yesterday).findByText('$4.25')).toBeInTheDocument();
    expect(within(yesterday).getByText('33.3%')).toBeInTheDocument();
    expect(yesterday.nextElementSibling).toBeNull();
    expect(
      requests().some(url => url.endsWith('/v1/cluster-cost/yesterday')),
    ).toBe(true);
  });

  it('still shows yesterday’s spend when the month’s table fails, and does not show the month’s cards', async () => {
    await renderPage({
      path,
      months: {
        '2026-11': { status: 500, body: { error: 'the cost table is down' } },
        '2026-10': reply(OCTOBER),
      },
    });

    expect(
      await screen.findByText(
        'Could not load the cost per application: the cost table is down',
      ),
    ).toBeInTheDocument();
    expect(
      await within(card(YESTERDAY_TITLE)).findByText('$4.25'),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('heading', { name: 'Shared database', level: 2 }),
    ).toBeNull();
  });
});

describe('without the cost read permission', () => {
  const refused: Reply = {
    status: 403,
    body: { error: { name: 'NotAllowedError', message: '' } },
  };

  it.each(['overview', 'apps', 'infrastructure', 'bill'])(
    'names the permission on the %s tab',
    async tab => {
      await renderPage({
        path: `/?tab=${tab}`,
        months: { '2026-11': refused, '2026-10': refused },
        bill: refused,
        yesterday: refused,
      });

      const messages = await screen.findAllByText(
        /You do not have permission to see AWS costs/,
      );
      messages.forEach(message =>
        expect(message).toHaveTextContent('cost-insights-aws.cost.read'),
      );
      expect(screen.queryByText(/object Object|Forbidden/)).toBeNull();
    },
  );
});
