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
  CostPerAppRow,
  CostPerAppTable,
} from '../../api/CostPerAppClient';

// The month picker is built from the calendar, so the test fixes it:
// December 2026 is open, and November 2026 is the last closed month.
const TODAY = new Date(2026, 11, 3);

type Lines = Record<CostPerAppLineKey, number | null>;
const ZERO = Object.fromEntries(
  COST_PER_APP_LINE_KEYS.map(key => [key, 0]),
) as Lines;
type Reply = { status: number; body: unknown };

const amountsOf = (lines: Lines) =>
  Object.fromEntries(
    COST_PER_APP_LINE_KEYS.map(key => [
      key,
      lines[key] === null
        ? { status: 'unavailable', amount: null }
        : { status: 'ok', amount: lines[key] },
    ]),
  ) as CostPerAppRow['amounts'];

// A row's total and database-plus-files are known only when their parts are.
function app(name: string, values: Partial<Lines>): CostPerAppRow {
  const lines = { ...ZERO, ...values } as Lines;
  const parts = COST_PER_APP_LINE_KEYS.map(key => lines[key]);
  return {
    app: name,
    amounts: amountsOf(lines),
    databaseAndFiles:
      lines.database === null || lines.files === null
        ? null
        : lines.database + lines.files,
    total: parts.includes(null) ? null : parts.reduce((a, v) => a! + v!, 0),
    database: null,
  };
}

const table = (
  month: string,
  bill: number,
  rows: CostPerAppRow[],
  unassignedTotal: number,
): CostPerAppTable => ({
  month,
  currency: 'USD',
  bill,
  rows,
  // The unassigned cluster lines are unmeasured, as in the backend.
  unassigned: {
    amounts: amountsOf({
      ...ZERO,
      clusterDirect: null,
      idle: null,
      platformServices: null,
    }),
    databaseAndFiles: 0,
    total: unassignedTotal,
  },
  databaseServer: null,
});

// Totals: app-a 17.5, app-b 65.5, app-c 25; database plus files 7.5, 18.5, 20.
const APP_A = app('app-a', { clusterDirect: 10, database: 7, files: 0.5 });
const APP_B = app('app-b', {
  clusterDirect: 30,
  idle: 10,
  platformServices: 5,
  database: 17,
  files: 1.5,
  sharedAws: 2,
});
const APP_C = app('app-c', { clusterDirect: 5, database: 19, files: 1 });
// app-e has no cluster measure, so its total is unknown.
const APP_E = app('app-e', { clusterDirect: null, database: 30 });

const COMPLETE = table('2026-11', 120, [APP_A, APP_B, APP_C], 12);
const PREVIOUS = table(
  '2026-10',
  100,
  [
    app('app-a', { clusterDirect: 5, database: 10 }),
    app('app-c', { clusterDirect: 5, database: 20 }),
  ],
  60,
);
// The cluster source failed: every cluster figure is unknown.
const NO_CLUSTER = table(
  '2026-11',
  120,
  [
    app('app-a', { clusterDirect: null, database: 7, files: 0.5 }),
    app('app-c', { clusterDirect: null, database: 19, files: 1 }),
  ],
  12,
);
// The backend could not split the month, so Unassigned is unknown.
const UNSPLIT: CostPerAppTable = (base => ({
  ...base,
  unassigned: { ...base.unassigned, total: null, databaseAndFiles: null },
}))(table('2026-11', 150, [app('app-a', { database: null })], 0));
const INCOMPLETE = table('2026-11', 150, [APP_A, APP_B, APP_C, APP_E], 42);
// The bill is smaller than the apps' sum, so Unassigned is negative.
const NEGATIVE = table('2026-11', 104.8, [APP_A, APP_B, APP_C], -3.2);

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

function appOrder(): string[] {
  return screen.getAllByRole('link').map(link => link.textContent ?? '');
}

const withPrevious = (current: CostPerAppTable) => ({
  [current.month]: reply(current),
  '2026-10': reply(PREVIOUS),
});

describe('AppCostCard', () => {
  it('shows the month totals reconciled with the bill, and the change per app', async () => {
    await renderCard(withPrevious(COMPLETE));

    expect(await screen.findByText('$108.00')).toBeInTheDocument();
    expect(within(tile('AWS bill')).getByText('$120.00')).toBeInTheDocument();
    const assigned = tile('Assigned to apps');
    expect(within(assigned).getByText('$108.00')).toBeInTheDocument();
    expect(within(assigned).getByText('90% of the bill')).toBeInTheDocument();
    const unassigned = tile('Unassigned');
    expect(within(unassigned).getByText('$12.00')).toBeInTheDocument();
    expect(within(unassigned).getByText('10% of the bill')).toBeInTheDocument();
    expect(
      within(tile('Database + files, all apps')).getByText('$46.00'),
    ).toBeInTheDocument();
    expect(
      within(tile('Cluster, estimated')).getByText('$60.00'),
    ).toBeInTheDocument();
    expect(
      await within(tile('AWS bill')).findByText(
        '$20.00 more than October 2026',
      ),
    ).toBeInTheDocument();
    expect(
      within(rowOf('app-a')).getByText('+$2.50 vs Oct'),
    ).toBeInTheDocument();
  });

  it('says when Unassigned is negative, with a signed figure', async () => {
    await renderCard(withPrevious(NEGATIVE));

    expect(
      await screen.findByText(
        'The in-cluster estimate exceeds the bill by $3.20.',
      ),
    ).toBeInTheDocument();
    expect(within(tile('Unassigned')).getByText('-$3.20')).toBeInTheDocument();
  });

  it('sorts by the chosen metric, puts rows without it last, and alerts about an incomplete month', async () => {
    await renderCard(withPrevious(INCOMPLETE));

    await screen.findByText('1 app has unmeasured lines this month.');
    expect(within(tile('Assigned to apps')).getByText('—')).toBeInTheDocument();
    expect(appOrder()).toEqual(['app-b', 'app-c', 'app-a', 'app-e']);

    fireEvent.click(screen.getByRole('button', { name: 'Database + files' }));

    await waitFor(() => {
      expect(appOrder()).toEqual(['app-e', 'app-c', 'app-b', 'app-a']);
    });
  });

  it('shows a dash for Unassigned when the month cannot be split, never NaN', async () => {
    await renderCard({ '2026-11': reply(UNSPLIT), '2026-10': reply(PREVIOUS) });

    await screen.findByText(/unmeasured lines this month/);
    expect(within(tile('Unassigned')).getByText('—')).toBeInTheDocument();
    expect(screen.queryByText(/NaN/)).toBeNull();
  });

  it('shows dashes, never $0.00, when the in-cluster source fails', async () => {
    await renderCard({
      '2026-11': reply(NO_CLUSTER),
      '2026-10': reply(PREVIOUS),
    });

    await screen.findByText(/apps have unmeasured lines/);
    expect(
      within(tile('Cluster, estimated')).getByText('—'),
    ).toBeInTheDocument();
    // Cells: expand, application, cluster, database, files, shared, database + files, total.
    const clusterCell = within(rowOf('app-a')).getAllByRole('cell')[2];
    expect(clusterCell).toHaveTextContent('—');
    expect(clusterCell).not.toHaveTextContent('$0.00');
  });

  it('shows an error with Retry, and dashes in the tiles, when the table fails', async () => {
    const replies = withPrevious(COMPLETE);
    replies['2026-11'] = { status: 500, body: { error: 'boom' } };
    await renderCard(replies);

    expect(
      await screen.findByText('Could not load the cost per application: boom'),
    ).toBeInTheDocument();
    expect(within(tile('Assigned to apps')).getByText('—')).toBeInTheDocument();

    replies['2026-11'] = reply(COMPLETE);
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));

    expect(await screen.findByText('$108.00')).toBeInTheDocument();
  });

  it('loads the six closed months only when the history view is opened', async () => {
    const fetchApi = await renderCard({
      ...withPrevious(COMPLETE),
      '2026-09': reply(table('2026-09', 80, [], 80)),
      '2026-08': { status: 500, body: { error: 'boom' } },
    });
    await screen.findByText('$108.00');

    const requested = (month: string) =>
      fetchApi.fetch.mock.calls.some(c => String(c[0]).includes(month));
    expect(requested('month=2026-09')).toBe(false);

    fireEvent.click(screen.getByRole('button', { name: 'Last 6 months' }));

    expect(
      await screen.findByRole('button', {
        name: 'August 2026: Could not load',
      }),
    ).toBeInTheDocument();
    expect(requested('month=2026-09')).toBe(true);
  });

  it('links each app to its owner tab with the selected month', async () => {
    await renderCard(withPrevious(COMPLETE));

    expect(await screen.findByRole('link', { name: 'app-b' })).toHaveAttribute(
      'href',
      '/catalog/default/component/app-b/costs?month=2026-11',
    );
  });
});
