import { screen, within } from '@testing-library/react';
import {
  renderInTestApp,
  TestApiProvider,
  mockApis,
} from '@backstage/test-utils';
import { translationApiRef } from '@backstage/core-plugin-api/alpha';
import {
  CostPerAppRow,
  CostPerAppTable,
  DatabaseDetail,
  DatabaseServer,
  LineAmount,
} from '../../api/CostPerAppClient';
import { AdminDatabaseServerCard } from './AdminDatabaseServerCard';

const GIGABYTE = 1024 ** 3;
const BAR_LABEL = "How the server's cost was used in the month";
const IDLE_SENTENCE =
  'The server was idle most of the month; a smaller instance class would cost less.';
const BAR_CAPTION =
  "The bar shows the server cost only. Storage, backups and I/O are split by each database's size.";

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
      platformServices: UNMEASURED,
      database: UNMEASURED,
      files: UNMEASURED,
      sharedAws: UNMEASURED,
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

async function renderCard(table: CostPerAppTable) {
  await renderInTestApp(
    <TestApiProvider apis={[[translationApiRef, mockApis.translation()]]}>
      <AdminDatabaseServerCard table={table} />
    </TestApiProvider>,
  );
}

describe('shared database server card', () => {
  it('shows the server cost, the storage cost and the idle share of the month', async () => {
    await renderCard(
      tableWith(SERVER, [row('app-a', APP_A), row('app-b', APP_B)]),
    );

    expect(screen.getByText('$100.00')).toBeInTheDocument();
    expect(screen.getByText('$25.00')).toBeInTheDocument();
    expect(screen.getByText('40%')).toBeInTheDocument();
  });

  it('splits the bar into each app, other databases and idle, and fills it to 100%', async () => {
    await renderCard(
      tableWith(SERVER, [row('app-a', APP_A), row('app-b', APP_B)]),
    );

    const bar = screen.getByRole('img', { name: BAR_LABEL });
    const widths = Array.from(bar.children).map(segment =>
      parseFloat((segment as HTMLElement).style.width),
    );

    expect(widths).toHaveLength(4);
    expect(widths[0]).toBeCloseTo(30);
    expect(widths[1]).toBeCloseTo(20);
    expect(widths[2]).toBeCloseTo(10);
    expect(widths[3]).toBeCloseTo(40);
    expect(widths.reduce((acc, width) => acc + width, 0)).toBeCloseTo(100);
  });

  it('names each app in the legend with its color and amount, in the same order as the bar', async () => {
    await renderCard(
      tableWith(SERVER, [row('app-a', APP_A), row('app-b', APP_B)]),
    );

    const bar = screen.getByRole('img', { name: BAR_LABEL });
    const items = within(screen.getByRole('list')).getAllByRole('listitem');

    expect(items).toHaveLength(4);
    expect(within(items[0]).getByText('app-a')).toBeInTheDocument();
    expect(within(items[0]).getByText('$30.00')).toBeInTheDocument();
    expect(within(items[1]).getByText('app-b')).toBeInTheDocument();
    expect(within(items[1]).getByText('$20.00')).toBeInTheDocument();
    expect(within(items[2]).getByText('Other databases')).toBeInTheDocument();
    expect(within(items[2]).getByText('$10.00')).toBeInTheDocument();
    expect(within(items[3]).getByText('Idle')).toBeInTheDocument();
    expect(within(items[3]).getByText('$40.00')).toBeInTheDocument();

    items.forEach((item, index) => {
      const swatch = item.firstElementChild as HTMLElement;
      const segment = bar.children[index] as HTMLElement;
      expect(swatch.style.background).toBe(segment.style.background);
    });
  });

  it('lists each app with its sessions, share, size, server, idle and data', async () => {
    await renderCard(
      tableWith(SERVER, [row('app-a', APP_A), row('app-b', APP_B)]),
    );

    const appRow = within(screen.getByRole('table'))
      .getByText('app-a')
      .closest('tr') as HTMLElement;
    const cells = within(appRow)
      .getAllByRole('cell')
      .map(cell => cell.textContent);

    expect(cells).toEqual([
      'app-a',
      '0.5',
      '30%',
      '2.1 GiB',
      '$30.00',
      '$24.00',
      '$2.40',
    ]);
  });

  it('captions the bar with the server cost only, under either idle rule', async () => {
    await renderCard(
      tableWith({ ...SERVER, idleRule: 'platform' }, [row('app-a', APP_A)]),
    );

    expect(screen.getByText(BAR_CAPTION)).toBeInTheDocument();
  });

  it.each([
    [
      'share',
      [
        'App',
        'Active sessions',
        'Share of server',
        'Size',
        'Server',
        'Idle',
        'Data',
      ],
    ],
    [
      'platform',
      ['App', 'Active sessions', 'Share of server', 'Size', 'Server', 'Data'],
    ],
  ] as const)(
    'shows the Idle column only under the share rule (%s)',
    async (idleRule, headers) => {
      await renderCard(
        tableWith({ ...SERVER, idleRule }, [row('app-a', APP_A)]),
      );

      const columns = within(screen.getByRole('table'))
        .getAllByRole('columnheader')
        .map(cell => cell.textContent);

      expect(columns).toEqual(headers);
    },
  );

  it('leaves the idle cell out of each app row under the platform rule', async () => {
    await renderCard(
      tableWith({ ...SERVER, idleRule: 'platform' }, [row('app-a', APP_A)]),
    );

    const appRow = within(screen.getByRole('table'))
      .getByText('app-a')
      .closest('tr') as HTMLElement;
    const cells = within(appRow)
      .getAllByRole('cell')
      .map(cell => cell.textContent);

    expect(cells).toEqual([
      'app-a',
      '0.5',
      '30%',
      '2.1 GiB',
      '$30.00',
      '$2.40',
    ]);
  });

  it('shows the explained dash in every cell of an app whose database is unmeasured', async () => {
    await renderCard(
      tableWith(SERVER, [row('app-a', APP_A), row('app-c', null)]),
    );

    const unmeasuredRow = within(screen.getByRole('table'))
      .getByText('app-c')
      .closest('tr') as HTMLElement;

    expect(
      within(unmeasuredRow).getAllByRole('button', {
        name: 'Not measured this month',
      }),
    ).toHaveLength(6);
  });

  it.each([
    [0.7, false],
    [0.71, true],
  ])(
    'shows the idle sentence only when idle passes 70%% of the month (share %s)',
    async (unusedShare, shown) => {
      await renderCard(
        tableWith({ ...SERVER, unusedShare }, [row('app-a', APP_A)]),
      );

      expect(screen.queryAllByText(IDLE_SENTENCE)).toHaveLength(shown ? 1 : 0);
    },
  );

  it.each([
    [
      'share',
      'Idle capacity is divided among the apps in proportion to their use of the server.',
    ],
    ['platform', 'Idle capacity is not charged to any app.'],
  ] as const)(
    'explains the idle rule when it is %s',
    async (idleRule, sentence) => {
      await renderCard(
        tableWith({ ...SERVER, idleRule }, [row('app-a', APP_A)]),
      );

      expect(screen.getByText(sentence)).toBeInTheDocument();
    },
  );

  it('says the server was not measured, with no bar, when the month has no server figures', async () => {
    await renderCard(tableWith(null, [row('app-a', APP_A)]));

    expect(
      screen.getByText('The shared server was not measured this month.'),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('img', { name: BAR_LABEL }),
    ).not.toBeInTheDocument();
  });
});
