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
const NOT_MEASURED = {
  clusterDirect: UNMEASURED,
  idle: UNMEASURED,
  platformServices: UNMEASURED,
  database: UNMEASURED,
  files: UNMEASURED,
  sharedAws: UNMEASURED,
};

const row = (app: string, database: DatabaseDetail | null): CostPerAppRow => ({
  app,
  amounts: NOT_MEASURED,
  databaseAndFiles: null,
  total: null,
  database,
});

const tableWith = (
  server: DatabaseServer | null,
  rows: CostPerAppRow[],
): CostPerAppTable => ({
  month: '2026-11',
  currency: 'USD',
  bill: 120,
  rows,
  unassigned: { amounts: NOT_MEASURED, databaseAndFiles: null, total: null },
  databaseServer: server,
});

const renderCard = (table: CostPerAppTable) =>
  renderInTestApp(
    <TestApiProvider apis={[[translationApiRef, mockApis.translation()]]}>
      <AdminDatabaseServerCard table={table} />
    </TestApiProvider>,
  );

describe('shared database server card', () => {
  it('shows the month figures, the bar split and the legend with each app', async () => {
    await renderCard(
      tableWith(SERVER, [row('app-a', APP_A), row('app-b', APP_B)]),
    );

    expect(screen.getByText('$100.00')).toBeInTheDocument();
    expect(screen.getByText('$25.00')).toBeInTheDocument();
    expect(screen.getByText('40%')).toBeInTheDocument();
    const bar = screen.getByRole('img', { name: BAR_LABEL });
    const widths = Array.from(bar.children).map(segment =>
      parseFloat((segment as HTMLElement).style.width),
    );
    expect(widths).toEqual([30, 20, 10, 40]);
    const items = within(screen.getByRole('list')).getAllByRole('listitem');
    expect(items.map(item => item.textContent)).toEqual([
      'app-a$30.00',
      'app-b$20.00',
      'Other databases$10.00',
      'Idle$40.00',
    ]);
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
      ['app-a', '0.5', '30%', '2.1 GiB', '$30.00', '$24.00', '$2.40'],
    ],
    [
      'platform',
      ['App', 'Active sessions', 'Share of server', 'Size', 'Server', 'Data'],
      ['app-a', '0.5', '30%', '2.1 GiB', '$30.00', '$2.40'],
    ],
  ] as const)(
    'shows the Idle column only under the share rule (%s)',
    async (idleRule, headers, cells) => {
      await renderCard(
        tableWith({ ...SERVER, idleRule }, [row('app-a', APP_A)]),
      );

      const table = within(screen.getByRole('table'));
      const text = (items: HTMLElement[]) => items.map(i => i.textContent);
      expect(text(table.getAllByRole('columnheader'))).toEqual(headers);
      const appRow = table.getByText('app-a').closest('tr') as HTMLElement;
      expect(text(within(appRow).getAllByRole('cell'))).toEqual(cells);
    },
  );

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

  it('says the server was not measured, with no bar, when the month has no server figures', async () => {
    await renderCard(tableWith(null, [row('app-a', APP_A)]));

    expect(
      screen.getByText('The shared server was not measured this month.'),
    ).toBeInTheDocument();
    expect(screen.queryByRole('img', { name: BAR_LABEL })).toBeNull();
  });
});
