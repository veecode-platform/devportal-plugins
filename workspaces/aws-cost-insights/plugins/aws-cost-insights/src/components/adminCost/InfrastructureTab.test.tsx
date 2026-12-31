import { screen, within } from '@testing-library/react';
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
import {
  CostPerAppRow,
  CostPerAppTable,
  DatabaseDetail,
  DatabaseServer,
  LineAmount,
} from '../../api/CostPerAppClient';
import { Load } from '../costShared';
import { InfrastructureTab } from './InfrastructureTab';

const GIGABYTE = 1024 ** 3;
const BAR_LABEL = "How the server's cost was used in the month";
// Month cost 100: the apps use 50 (30 and 20), other databases use 10, and 40 is idle.
const SERVER: DatabaseServer = {
  instanceCost: 100,
  dataCost: 25,
  usedByApps: 50,
  usedByOther: 10,
  unused: 40,
  unusedShare: 0.4,
  vcpus: 2,
  idleRule: 'share',
  totalSizeBytes: Math.round(3.4 * GIGABYTE),
};

const APP_A: DatabaseDetail = {
  server: 30,
  idle: 24,
  data: 2.4,
  avgActiveSessions: 0.5,
  capacityShare: 0.3,
  sizeBytes: Math.round(2.1 * GIGABYTE),
};

const APP_B: DatabaseDetail = {
  server: 20,
  idle: 16,
  data: 1.6,
  avgActiveSessions: 0.25,
  capacityShare: 0.2,
  sizeBytes: GIGABYTE,
};

const UNMEASURED: LineAmount = { status: 'unavailable', amount: null };

function row(app: string, database: DatabaseDetail | null): CostPerAppRow {
  return {
    app,
    amounts: {
      clusterDirect: UNMEASURED,
      idle: UNMEASURED,
      database: UNMEASURED,
      files: UNMEASURED,
    },
    databaseAndFiles: null,
    total: null,
    database,
  };
}

function tableWith(
  server: DatabaseServer | null,
  rows: CostPerAppRow[],
): CostPerAppTable {
  return {
    month: '2026-11',
    currency: 'USD',
    bill: 120,
    rows,
    unassigned: {
      amounts: row('unassigned', null).amounts,
      databaseAndFiles: null,
      total: null,
    },
    databaseServer: server,
  };
}

const YESTERDAY_ROUTE =
  'http://localhost/api/cost-insights-aws/v1/cluster-cost/yesterday';

// The yesterday route answers with the spend of the cluster unless a test says otherwise.
function answerYesterday(
  body: unknown = { window: 'yesterday', spend: 10, efficiency: 0.375 },
) {
  return jest.fn(async () => ({
    ok: true,
    status: 200,
    statusText: '',
    json: async () => body,
  }));
}

interface TabOptions {
  month?: string;
  fetch?: ReturnType<typeof answerYesterday>;
}

async function renderLoad(
  load: Load<CostPerAppTable>,
  { month = '2026-11', fetch = answerYesterday() }: TabOptions = {},
) {
  await renderInTestApp(
    <TestApiProvider
      apis={[
        [translationApiRef, mockApis.translation()],
        [
          discoveryApiRef,
          {
            getBaseUrl: async () => 'http://localhost/api/cost-insights-aws',
          } as unknown as DiscoveryApi,
        ],
        [fetchApiRef, { fetch } as unknown as FetchApi],
      ]}
    >
      <InfrastructureTab
        today={new Date('2026-12-03T12:00:00Z')}
        months={['2026-12', '2026-11']}
        month={month}
        onMonthChange={jest.fn()}
        tableOf={() => load}
        onRetry={jest.fn()}
        onOpen={jest.fn()}
      />
    </TestApiProvider>,
  );
  return { fetch };
}

function renderTab(table: CostPerAppTable, options?: TabOptions) {
  return renderLoad({ status: 'ok', value: table }, options);
}

const card = (name: string) =>
  within(screen.getByRole('heading', { name, level: 2 }).closest('section')!);
const text = (items: HTMLElement[]) => items.map(item => item.textContent);

describe('shared database card', () => {
  it('shows the cost of the server, and how much of it was used by the apps, by others, and by no one', async () => {
    await renderTab(
      tableWith(SERVER, [row('app-a', APP_A), row('app-b', APP_B)]),
    );

    const database = card('Shared database');
    ['$125.00', '$100.00', '$25.00'].forEach(amount =>
      expect(database.getByText(amount)).toBeInTheDocument(),
    );
    const bar = database.getByRole('img', { name: BAR_LABEL });
    expect(
      Array.from(bar.children).map(part => part.getAttribute('title')),
    ).toEqual(['Applications: 50%', 'Other databases: 10%', 'Idle: 40%']);
    expect(text(database.getAllByRole('listitem'))).toEqual([
      'Applications 50%',
      'Other databases 10%',
    ]);
    expect(database.getByText('Idle 40%')).toBeInTheDocument();
    expect(database.getByText('$40.00')).toBeInTheDocument();
    expect(
      database.getByText(
        'The percentages are of the server cost. Storage, backups and I/O are not in them.',
      ),
    ).toBeInTheDocument();
  });

  it.each([
    [
      'share',
      [
        'App',
        'Size',
        'Active sessions',
        'Share of server',
        'Server',
        'Idle',
        'Data',
      ],
      ['app-a', '2.1 GiB', '0.5', '30%', '$30.00', '$24.00', '$2.40'],
      'Idle capacity is divided among the apps in proportion to their use of the server.',
    ],
    [
      'platform',
      ['App', 'Size', 'Active sessions', 'Share of server', 'Server', 'Data'],
      ['app-a', '2.1 GiB', '0.5', '30%', '$30.00', '$2.40'],
      'Idle capacity is not charged to any app.',
    ],
  ] as const)(
    'has an idle column only under the %s rule that divides it, and says the rule',
    async (idleRule, headers, cells, sentence) => {
      await renderTab(
        tableWith({ ...SERVER, idleRule }, [row('app-a', APP_A)]),
      );

      const list = within(screen.getByRole('table'));
      expect(text(list.getAllByRole('columnheader'))).toEqual(headers);
      const appRow = list.getByText('app-a').closest('tr') as HTMLElement;
      expect(text(within(appRow).getAllByRole('cell'))).toEqual(cells);
      expect(screen.getByText(sentence)).toBeInTheDocument();
    },
  );

  it('lists only the apps that keep data in it', async () => {
    const unused: DatabaseDetail = {
      server: 0,
      idle: 0,
      data: 0,
      avgActiveSessions: 0,
      capacityShare: 0,
      sizeBytes: 0,
    };
    await renderTab(
      tableWith(SERVER, [
        row('app-a', APP_A),
        row('app-c', unused),
        row('app-d', null),
      ]),
    );

    expect(screen.getByText('app-a')).toBeInTheDocument();
    expect(screen.queryByText('app-c')).toBeNull();
    expect(screen.queryByText('app-d')).toBeNull();
  });

  it('says the server was not measured, with no bar', async () => {
    await renderTab(tableWith(null, [row('app-a', APP_A)]));

    expect(
      screen.getByText('The shared server was not measured this month.'),
    ).toBeInTheDocument();
    expect(screen.queryByRole('img', { name: BAR_LABEL })).toBeNull();
  });
});

describe('cluster card', () => {
  it('takes the money from the bill and lists each platform namespace by its share', async () => {
    await renderTab({
      ...tableWith(null, []),
      cluster: {
        machines: 40,
        controlPlane: 20,
        usage: {
          apps: 0.1,
          platform: 0.3,
          other: 0.0001,
          idle: 0.5999,
          platformNamespaces: [
            { namespace: 'observability', share: 0.2 },
            { namespace: 'keda', share: 0.1 },
          ],
        },
      },
    });

    const cluster = card('Cluster');
    ['$60.00', '$40.00', '$20.00'].forEach(amount =>
      expect(cluster.getByText(amount)).toBeInTheDocument(),
    );
    expect(text(cluster.getAllByRole('listitem'))).toEqual([
      'Applications 10%',
      'Platform 30%',
      'Other <0.1%',
    ]);
    // 59.99% of $60.00.
    expect(cluster.getByText('Idle 60%')).toBeInTheDocument();
    expect(cluster.getByText('$35.99')).toBeInTheDocument();
    expect(text(cluster.getAllByRole('row')).slice(1)).toEqual([
      'observability20%',
      'keda10%',
    ]);
  });

  it('keeps the money when the use was not measured', async () => {
    await renderTab({
      ...tableWith(null, []),
      cluster: { machines: 40, controlPlane: 20, usage: null },
    });

    const cluster = card('Cluster');
    expect(cluster.getByText('$60.00')).toBeInTheDocument();
    expect(
      cluster.getByText('The use of the cluster was not measured this month.'),
    ).toBeInTheDocument();
    expect(cluster.queryByRole('list')).toBeNull();
  });
});

describe("yesterday's cluster spend", () => {
  const YESTERDAY = 'In-cluster spend yesterday';
  const section = (name: string) =>
    screen.getByRole('heading', { name, level: 2 }).closest('section')!;

  it('is the last card of the tab, after the database and the cluster cards', async () => {
    await renderTab(tableWith(SERVER, [row('app-a', APP_A)]));

    expect(section(YESTERDAY).previousElementSibling).toBe(section('Cluster'));
    expect(section(YESTERDAY).nextElementSibling).toBeNull();
  });

  it('shows yesterday’s spend and efficiency whatever month the tab shows', async () => {
    const { fetch } = await renderTab(
      tableWith(SERVER, [row('app-a', APP_A)]),
      { month: '2026-10' },
    );

    const yesterday = within(section(YESTERDAY));
    expect(await yesterday.findByText('$10.00')).toBeInTheDocument();
    expect(yesterday.getByText('37.5%')).toBeInTheDocument();
    expect(fetch).toHaveBeenCalledWith(YESTERDAY_ROUTE);
  });

  it('still shows yesterday’s figures when the month’s table fails to load', async () => {
    await renderLoad({
      status: 'error',
      error: { message: 'the cost table could not be read' },
    });

    expect(await screen.findByText('$10.00')).toBeInTheDocument();
    expect(
      screen.getByText(
        'Could not load the cost per application: the cost table could not be read',
      ),
    ).toBeInTheDocument();
    expect(section(YESTERDAY)).toBeInTheDocument();
    expect(
      screen.queryByRole('heading', { name: 'Cluster', level: 2 }),
    ).toBeNull();
  });

  it('shows yesterday’s figures while the month’s table is still loading', async () => {
    await renderLoad({ status: 'loading' });

    expect(await screen.findByText('$10.00')).toBeInTheDocument();
    expect(section(YESTERDAY)).toBeInTheDocument();
  });

  it('says the cost is off, with no retry, when the portal has no OpenCost address', async () => {
    await renderLoad(
      { status: 'ok', value: tableWith(SERVER, [row('app-a', APP_A)]) },
      {
        fetch: jest.fn(async () => ({
          ok: false,
          status: 503,
          statusText: '',
          json: async () => ({
            error: 'cluster cost is not configured on this portal',
            code: 'opencost-not-configured',
          }),
        })),
      },
    );

    expect(
      await screen.findByText(
        'In-cluster spend is off on this portal, because the backend setting aws.costInsights.opencost.baseUrl has no value.',
      ),
    ).toBeInTheDocument();
    expect(
      within(section(YESTERDAY)).queryByRole('button', { name: 'Try again' }),
    ).toBeNull();
  });
});
