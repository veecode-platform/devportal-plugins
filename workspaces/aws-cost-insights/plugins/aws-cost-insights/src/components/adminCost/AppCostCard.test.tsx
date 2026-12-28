import { fireEvent, screen, waitFor, within } from '@testing-library/react';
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
import { AppCostCard } from './AppCostCard';
import {
  COST_PER_APP_LINE_KEYS,
  CostPerAppLineKey,
  CostPerAppPlatform,
  CostPerAppRow,
  CostPerAppTable,
  LineAmount,
} from '../../api/CostPerAppClient';

// The month picker is built from the calendar, so the test fixes it:
// December 2026 is open, and November 2026 is the last closed month.
const TODAY = new Date(2026, 11, 3);

type Lines = Record<CostPerAppLineKey, number | null>;
type Reply = { status: number; body: unknown };

const ok = (amount: number): LineAmount => ({ status: 'ok', amount });
const unavailable: LineAmount = { status: 'unavailable', amount: null };

const ZERO: Lines = {
  clusterDirect: 0,
  idle: 0,
  database: 0,
  files: 0,
};

function amountsOf(lines: Lines): CostPerAppRow['amounts'] {
  const amounts = {} as CostPerAppRow['amounts'];
  for (const key of COST_PER_APP_LINE_KEYS) {
    const value = lines[key];
    amounts[key] = value === null ? unavailable : ok(value);
  }
  return amounts;
}

// A row's total and database-plus-files are known only when their parts are.
function app(name: string, values: Partial<Lines>): CostPerAppRow {
  const lines = { ...ZERO, ...values };
  const parts = COST_PER_APP_LINE_KEYS.map(key => lines[key]);
  const total = parts.includes(null)
    ? null
    : parts.reduce<number>((acc, value) => acc + (value ?? 0), 0);
  const databaseAndFiles =
    lines.database === null || lines.files === null
      ? null
      : lines.database + lines.files;
  return {
    app: name,
    amounts: amountsOf(lines),
    databaseAndFiles,
    total,
    database: null,
  };
}

// The platform's cluster services and shared AWS for the month, kept apart from
// the apps: 5 + 2.
const PLATFORM: CostPerAppPlatform = {
  services: ok(5),
  sharedAws: ok(2),
  total: 7,
};

// The unassigned cluster lines are unmeasured by default, as in the backend.
function table(
  month: string,
  bill: number,
  rows: CostPerAppRow[],
  unassignedTotal: number,
  unassignedValues: Partial<Lines> = {},
  platform: CostPerAppPlatform | undefined = PLATFORM,
): CostPerAppTable {
  const lines: Lines = {
    clusterDirect: null,
    idle: null,
    database: 0,
    files: 0,
    ...unassignedValues,
  };
  return {
    month,
    currency: 'USD',
    bill,
    rows,
    platform,
    unassigned: {
      amounts: amountsOf(lines),
      databaseAndFiles: (lines.database ?? 0) + (lines.files ?? 0),
      total: unassignedTotal,
    },
    databaseServer: null,
  };
}

// Totals: app-a 17.5, app-b 58.5, app-c 25, so the apps add up to 101. Database
// plus files 7.5, 18.5, 20.
const APP_A = app('app-a', { clusterDirect: 10, database: 7, files: 0.5 });
const APP_B = app('app-b', {
  clusterDirect: 30,
  idle: 10,
  database: 17,
  files: 1.5,
});
const APP_C = app('app-c', { clusterDirect: 5, database: 19, files: 1 });
const APP_E = app('app-e', { clusterDirect: null, database: 30 });

const COMPLETE = table('2026-11', 120, [APP_A, APP_B, APP_C], 12);

const PREVIOUS = table(
  '2026-10',
  100,
  [
    app('app-a', { clusterDirect: 5, database: 10 }),
    app('app-c', { clusterDirect: 5, database: 20 }),
  ],
  56,
  {},
  { services: ok(3), sharedAws: ok(1), total: 4 },
);

// app-e has no cluster measure, so its total is unknown and it has no bar by total.
const INCOMPLETE = table('2026-11', 150, [APP_A, APP_B, APP_C, APP_E], 42);

// The bill is smaller than the apps' sum, so Unassigned is negative.
const NEGATIVE = table('2026-11', 104.8, [APP_A, APP_B, APP_C], -3.2);

// Without cluster data the platform's services are unmeasured, so its total and
// Unassigned's total are unknown too.
const NO_CLUSTER_BASE = table(
  '2026-11',
  120,
  [
    app('app-a', { clusterDirect: null, database: 7, files: 0.5 }),
    app('app-b', { clusterDirect: null, database: 17, files: 1.5 }),
    app('app-c', { clusterDirect: null, database: 19, files: 1 }),
  ],
  12,
  {},
  { services: unavailable, sharedAws: ok(2), total: null },
);
const NO_CLUSTER: CostPerAppTable = {
  ...NO_CLUSTER_BASE,
  unassigned: { ...NO_CLUSTER_BASE.unassigned, total: null },
};

const EMPTY = table('2026-11', 40, [], 33);

// A month the backend cannot split: its Unassigned totals come back null.
const UNSPLIT_BASE = table(
  '2026-11',
  150,
  [app('app-a', { database: null }), app('app-b', { database: null })],
  0,
);
const UNSPLIT: CostPerAppTable = {
  ...UNSPLIT_BASE,
  unassigned: {
    ...UNSPLIT_BASE.unassigned,
    total: null,
    databaseAndFiles: null,
  },
};

function simpleTable(month: string, bill: number): CostPerAppTable {
  return table(month, bill, [], bill - 7);
}

function reply(body: CostPerAppTable): Reply {
  return { status: 200, body };
}

function fetchStub(replies: Record<string, Reply>) {
  return jest.fn(async (url: string) => {
    const { pathname, searchParams } = new URL(url);
    const found = pathname.endsWith('/v1/cost-per-app')
      ? replies[searchParams.get('month') ?? '']
      : undefined;
    if (!found) {
      return {
        ok: false,
        status: 404,
        statusText: 'Not Found',
        json: async () => ({ error: 'no data' }),
      };
    }
    return {
      ok: found.status < 400,
      status: found.status,
      statusText: '',
      json: async () => found.body,
    };
  });
}

async function renderCard(replies: Record<string, Reply>) {
  const fetchApi = { fetch: fetchStub(replies) };
  const discoveryApi = {
    getBaseUrl: jest.fn(
      async (pluginId: string) => `http://localhost:7007/api/${pluginId}`,
    ),
  } as unknown as DiscoveryApi;

  await renderInTestApp(
    <TestApiProvider
      apis={[
        [translationApiRef, mockApis.translation()],
        [discoveryApiRef, discoveryApi],
        [fetchApiRef, fetchApi as unknown as FetchApi],
      ]}
    >
      <AppCostCard today={TODAY} />
    </TestApiProvider>,
  );

  return fetchApi;
}

// The label of a tile is the first match: the tiles come before the table.
function tile(label: string): HTMLElement {
  return screen.getAllByText(label, { exact: true })[0]
    .parentElement as HTMLElement;
}

function rowOf(name: string): HTMLElement {
  return screen.getByText(name).closest('tr') as HTMLElement;
}

// The Platform row, found by its label. The tile has the same word, outside the table.
function platformRow(): HTMLElement {
  const label = screen
    .getAllByText('Platform', { exact: true })
    .find(element => element.closest('tr') !== null);
  return label?.closest('tr') as HTMLElement;
}

function appOrder(): string[] {
  return screen.getAllByRole('link').map(link => link.textContent ?? '');
}

describe('AppCostCard', () => {
  it('says how many days of the month have cluster data when some are missing', async () => {
    await renderCard({
      '2026-11': reply({
        ...COMPLETE,
        coverage: {
          periodDays: 30,
          clusterDays: 0,
          databaseDays: 0,
          filesDays: 0,
        },
      }),
      '2026-10': reply(PREVIOUS),
    });

    expect(
      await screen.findByText(
        'Days measured out of the 30 of the period: cluster 0, database 0, files 0.',
      ),
    ).toBeInTheDocument();
  });

  it('shows the month totals in the tiles, with each share of the bill', async () => {
    await renderCard({
      '2026-11': reply(COMPLETE),
      '2026-10': reply(PREVIOUS),
    });

    expect(await screen.findByText('$101.00')).toBeInTheDocument();
    expect(within(tile('AWS bill')).getByText('$120.00')).toBeInTheDocument();
    const assigned = tile('Assigned to apps');
    expect(within(assigned).getByText('$101.00')).toBeInTheDocument();
    expect(within(assigned).getByText('84.2% of the bill')).toBeInTheDocument();
    const platform = tile('Platform');
    expect(within(platform).getByText('$7.00')).toBeInTheDocument();
    expect(within(platform).getByText('5.8% of the bill')).toBeInTheDocument();
    const unassigned = tile('Unassigned');
    expect(within(unassigned).getByText('$12.00')).toBeInTheDocument();
    expect(within(unassigned).getByText('10% of the bill')).toBeInTheDocument();
    expect(
      within(tile('Database + files, all apps')).getByText('$46.00'),
    ).toBeInTheDocument();
    expect(
      within(tile('Apps in the cluster, estimated')).getByText('$55.00'),
    ).toBeInTheDocument();
  });

  it('shows the platform in its own row, with services in the cluster column and no database or files', async () => {
    await renderCard({
      '2026-11': reply(COMPLETE),
      '2026-10': reply(PREVIOUS),
    });
    await screen.findByText('$101.00');

    const cells = within(platformRow()).getAllByRole('cell');
    expect(cells).toHaveLength(7);
    expect(cells[1]).toHaveTextContent('Platform');
    expect(cells[2]).toHaveTextContent('$5.00');
    expect(cells[3]).toHaveTextContent('—');
    expect(cells[4]).toHaveTextContent('—');
    expect(cells[5]).toHaveTextContent('—');
    expect(cells[6]).toHaveTextContent('$7.00');
    expect(
      screen.queryByRole('columnheader', { name: 'Shared AWS' }),
    ).toBeNull();
  });

  it('explains the platform line from its help button', async () => {
    await renderCard({
      '2026-11': reply(COMPLETE),
      '2026-10': reply(PREVIOUS),
    });

    fireEvent.click(
      await screen.findByRole('button', { name: 'How Platform is calculated' }),
    );

    expect(
      screen.getByText(
        'Platform services and shared AWS, kept with the platform instead of divided among apps.',
      ),
    ).toBeInTheDocument();
  });

  it('hides the Platform row and tile when the backend sends no platform', async () => {
    const older: CostPerAppTable = { ...COMPLETE, platform: undefined };
    await renderCard({
      '2026-11': reply(older),
      '2026-10': reply(PREVIOUS),
    });

    await screen.findByText('$101.00');
    expect(screen.queryByText('Platform')).toBeNull();
    expect(
      screen.queryByRole('button', { name: 'How Platform is calculated' }),
    ).toBeNull();
    expect(within(tile('Unassigned')).getByText('$12.00')).toBeInTheDocument();
  });

  it('shows dashes for the platform figures when the in-cluster source fails', async () => {
    await renderCard({
      '2026-11': reply(NO_CLUSTER),
      '2026-10': reply(PREVIOUS),
    });

    await screen.findByText(/3 apps have unmeasured lines/);
    expect(within(tile('Platform')).getByText('—')).toBeInTheDocument();
    const cells = within(platformRow()).getAllByRole('cell');
    expect(cells[2]).toHaveTextContent('—');
    expect(cells[6]).toHaveTextContent('—');
    expect(cells[6]).not.toHaveTextContent('$');
  });

  it('explains only the part of Unassigned that no line claims, without counting the platform again', async () => {
    await renderCard({
      '2026-11': reply(
        table('2026-11', 120, [APP_A, APP_B, APP_C], 12, { database: 2 }),
      ),
      '2026-10': reply(PREVIOUS),
    });

    expect(
      await screen.findByText(/^\$10\.00 of the bill is not matched/),
    ).toBeInTheDocument();
  });

  it('shows the change against the previous closed month in dollars, per app', async () => {
    await renderCard({
      '2026-11': reply(COMPLETE),
      '2026-10': reply(PREVIOUS),
    });

    expect(
      await within(tile('AWS bill')).findByText(
        '$20.00 more than October 2026',
      ),
    ).toBeInTheDocument();
    expect(
      within(rowOf('app-a')).getByText('+$2.50 vs Oct'),
    ).toBeInTheDocument();
    expect(
      within(rowOf('app-c')).getByText('≈ same as Oct'),
    ).toBeInTheDocument();
    expect(within(rowOf('app-b')).getByText('no Oct data')).toBeInTheDocument();
  });

  it('sorts by the chosen metric, and puts rows without it last', async () => {
    await renderCard({
      '2026-11': reply(INCOMPLETE),
      '2026-10': reply(PREVIOUS),
    });

    await screen.findByText('1 app has unmeasured lines this month.');
    expect(appOrder()).toEqual(['app-b', 'app-c', 'app-a', 'app-e']);

    fireEvent.click(screen.getByRole('button', { name: 'Database + files' }));

    await waitFor(() => {
      expect(appOrder()).toEqual(['app-e', 'app-c', 'app-b', 'app-a']);
    });
  });

  it('explains an incomplete month with one alert, and never says the rows add up', async () => {
    await renderCard({
      '2026-11': reply(INCOMPLETE),
      '2026-10': reply(PREVIOUS),
    });

    expect(
      await screen.findByText('1 app has unmeasured lines this month.'),
    ).toBeInTheDocument();
    expect(within(tile('Assigned to apps')).getByText('—')).toBeInTheDocument();
    expect(screen.queryByText(/add up/i)).toBeNull();
  });

  describe('in a month with no database or files measurement', () => {
    // The backend's totals: cluster only, with the rest in Unassigned.
    const clusterOnly = (name: string, clusterDirect: number) => ({
      ...app(name, { clusterDirect, database: null, files: null }),
      total: clusterDirect,
    });
    const CLUSTER_ONLY = table(
      '2026-11',
      120,
      [clusterOnly('app-a', 10), clusterOnly('app-b', 40)],
      63,
      { database: null, files: null },
    );
    const NOTE =
      'Not measured this month: Database, Files. The application totals leave that cost out, and it stays in Unassigned.';

    it('shows the totals of what was measured with one note, and no warning about each app', async () => {
      await renderCard({
        '2026-11': reply(CLUSTER_ONLY),
        '2026-10': reply(PREVIOUS),
      });

      expect(await screen.findByText(NOTE)).toBeInTheDocument();
      expect(screen.queryByText(/unmeasured lines this month/)).toBeNull();
      expect(
        within(tile('Assigned to apps')).getByText('$50.00'),
      ).toBeInTheDocument();
      expect(
        within(tile('Unassigned')).getByText('$63.00'),
      ).toBeInTheDocument();
      expect(
        screen.getByText(
          /^\$63\.00 of the bill .* not measured this month \(Database, Files\)/,
        ),
      ).toBeInTheDocument();
    });

    it('does not compare an app with a month that measured other lines', async () => {
      await renderCard({
        '2026-11': reply(CLUSTER_ONLY),
        '2026-10': reply(PREVIOUS),
      });

      await screen.findByText(NOTE);
      expect(
        await within(rowOf('app-a')).findByText('no Oct data'),
      ).toBeInTheDocument();
    });

    it('marks the month as incomplete in the history', async () => {
      await renderCard({
        '2026-11': reply(CLUSTER_ONLY),
        '2026-10': reply(PREVIOUS),
      });
      await screen.findByText(NOTE);

      fireEvent.click(screen.getByRole('button', { name: 'Last 6 months' }));

      expect(
        await screen.findByRole('button', {
          name: 'November 2026: $50.00 · Incomplete',
        }),
      ).toBeInTheDocument();
    });
  });

  it('shows the Unassigned amount in its figures row, and the explanation in a full-width row under it', async () => {
    await renderCard({
      '2026-11': reply(COMPLETE),
      '2026-10': reply(PREVIOUS),
    });

    const note = await screen.findByText(/\$12\.00 of the bill is not matched/);
    const explanationRow = note.closest('tr') as HTMLElement;
    const cells = within(explanationRow).getAllByRole('cell');

    expect(cells).toHaveLength(1);
    expect(cells[0]).toHaveAttribute('colspan', '7');
    expect(
      within(explanationRow.previousElementSibling as HTMLElement).getByText(
        '$12.00',
      ),
    ).toBeInTheDocument();
  });

  it('says when Unassigned is negative, in a row of its own, with a signed figure', async () => {
    await renderCard({
      '2026-11': reply(NEGATIVE),
      '2026-10': reply(PREVIOUS),
    });

    const explanation = await screen.findByText(
      'The in-cluster estimate exceeds the bill by $3.20.',
    );
    expect(
      within(explanation.closest('tr') as HTMLElement).getAllByRole('cell'),
    ).toHaveLength(1);
    expect(within(tile('Unassigned')).getByText('-$3.20')).toBeInTheDocument();
  });

  it('shows a dash for Unassigned when the backend cannot split the month, never NaN', async () => {
    await renderCard({ '2026-11': reply(UNSPLIT), '2026-10': reply(PREVIOUS) });

    expect(
      await screen.findByText('2 apps have unmeasured lines this month.'),
    ).toBeInTheDocument();
    expect(within(tile('Unassigned')).getByText('—')).toBeInTheDocument();
    expect(screen.queryByText(/NaN/)).toBeNull();
    expect(screen.queryByText(/is not matched to any app/)).toBeNull();
  });

  it('filters the apps, counts the matches, offers Clear when none match, and explains an empty month', async () => {
    await renderCard({
      '2026-11': reply(COMPLETE),
      '2026-10': reply(PREVIOUS),
    });
    await screen.findByText('$101.00');

    const search = screen.getByPlaceholderText('Filter application...');
    fireEvent.change(search, { target: { value: 'app-b' } });
    expect(screen.getByText('1 of 3 apps')).toBeInTheDocument();
    expect(appOrder()).toEqual(['app-b']);

    fireEvent.change(search, { target: { value: 'zzz' } });
    expect(screen.getByText('No apps match “zzz”')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Clear search' }));
    expect(appOrder()).toEqual(['app-b', 'app-c', 'app-a']);
  });

  it('explains an empty month instead of listing apps', async () => {
    await renderCard({ '2026-11': reply(EMPTY), '2026-10': reply(PREVIOUS) });

    expect(
      await screen.findByText('No application has cost in November 2026.'),
    ).toBeInTheDocument();
    expect(screen.queryAllByRole('link')).toHaveLength(0);
  });

  it('shows dashes, never $0.00, when the in-cluster source fails', async () => {
    await renderCard({
      '2026-11': reply(NO_CLUSTER),
      '2026-10': reply(PREVIOUS),
    });

    await screen.findByText(/3 apps have unmeasured lines/);
    expect(
      within(tile('Apps in the cluster, estimated')).getByText('—'),
    ).toBeInTheDocument();
    // Cells: expand, application, cluster, database, files, database + files, total.
    const clusterCell = within(rowOf('app-a')).getAllByRole('cell')[2];
    expect(clusterCell).toHaveTextContent('—');
    expect(clusterCell).not.toHaveTextContent('$0.00');
  });

  it('shows an error with Retry, and dashes in the tiles, when the table fails', async () => {
    const replies: Record<string, Reply> = {
      '2026-11': { status: 500, body: { error: 'boom' } },
      '2026-10': reply(PREVIOUS),
    };
    await renderCard(replies);

    expect(
      await screen.findByText('Could not load the cost per application: boom'),
    ).toBeInTheDocument();
    expect(within(tile('Assigned to apps')).getByText('—')).toBeInTheDocument();
    expect(screen.queryByText('$0.00')).toBeNull();

    replies['2026-11'] = reply(COMPLETE);
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));

    expect(await screen.findByText('$101.00')).toBeInTheDocument();
  });

  it('loads the six closed months only when the history view is opened', async () => {
    const fetchApi = await renderCard({
      '2026-11': reply(COMPLETE),
      '2026-10': reply(PREVIOUS),
      '2026-09': reply(simpleTable('2026-09', 80)),
      '2026-08': { status: 500, body: { error: 'boom' } },
      '2026-07': reply(simpleTable('2026-07', 60)),
      '2026-06': reply(simpleTable('2026-06', 50)),
    });
    await screen.findByText('$101.00');

    const requested = () =>
      fetchApi.fetch.mock.calls.map(call => String(call[0]));
    expect(requested().some(url => url.includes('month=2026-09'))).toBe(false);
    expect(requested().some(url => url.includes('month=2026-06'))).toBe(false);

    fireEvent.click(screen.getByRole('button', { name: 'Last 6 months' }));

    expect(
      await screen.findByRole('button', {
        name: 'August 2026: Could not load',
      }),
    ).toBeInTheDocument();
    expect(requested().some(url => url.includes('month=2026-06'))).toBe(true);
    expect(requested().some(url => url.includes('month=2026-09'))).toBe(true);

    fireEvent.click(
      screen.getByRole('button', { name: 'November 2026: $101.00' }),
    );
    expect(screen.queryByRole('button', { name: /^June 2026/ })).toBeNull();
    expect(
      within(tile('Assigned to apps')).getByText('$101.00'),
    ).toBeInTheDocument();
  });

  it('links each app to its owner tab with the selected month', async () => {
    await renderCard({
      '2026-11': reply(COMPLETE),
      '2026-10': reply(PREVIOUS),
    });

    const link = await screen.findByRole('link', { name: 'app-b' });
    expect(link).toHaveAttribute(
      'href',
      '/catalog/default/component/app-b/costs?month=2026-11',
    );
  });

  it('shows the shared database server below the ranking table', async () => {
    await renderCard({
      '2026-11': reply({
        ...COMPLETE,
        databaseServer: {
          instanceCost: 100,
          dataCost: 25,
          usedByApps: 0,
          usedByOther: 10,
          unused: 90,
          unusedShare: 0.9,
          vcpus: 2,
          idleRule: 'platform',
          totalSizeBytes: 0,
        },
      }),
      '2026-10': reply(PREVIOUS),
    });

    const ranking = await screen.findByRole('link', { name: 'app-b' });
    const heading = screen.getByRole('heading', {
      name: 'Shared database server',
    });
    expect(
      ranking.compareDocumentPosition(heading) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });
});
