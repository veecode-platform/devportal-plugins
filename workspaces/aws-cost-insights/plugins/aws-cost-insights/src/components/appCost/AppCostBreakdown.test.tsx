import { fireEvent, screen, within } from '@testing-library/react';
import {
  renderInTestApp,
  TestApiProvider,
  mockApis,
} from '@backstage/test-utils';
import { translationApiRef } from '@backstage/core-plugin-api/alpha';
import {
  AppCost,
  AppDatabaseDetail,
  AppLine,
  CostPerAppLineKey,
  DatabaseDetail,
} from '../../api/CostPerAppClient';
import { AppCostBreakdown } from './AppCostBreakdown';

const GIGABYTE = 1024 ** 3;

// The app's database amount is server + idle share + data: 6 + 1.1 + 2.4.
const DETAIL: DatabaseDetail = {
  server: 6,
  idle: 1.1,
  data: 2.4,
  avgActiveSessions: 0.12,
  capacityShare: 0.06,
  sizeBytes: Math.round(2.1 * GIGABYTE),
};

function lineOf(key: CostPerAppLineKey, amount: number | null): AppLine {
  const base = { key, label: key, source: 'opencost', split: 'direct' };
  return amount === null
    ? { ...base, status: 'unavailable', amount: null }
    : { ...base, status: 'ok', amount };
}

// Running is 13, data is 10 and shared is 3, so the total is 26.
function costWith(
  database: number | null,
  detail: AppDatabaseDetail | null,
  total: number | null = 26,
): AppCost {
  return {
    app: 'app-a',
    month: '2026-11',
    currency: 'USD',
    lines: [
      lineOf('clusterDirect', 10),
      lineOf('idle', 2),
      lineOf('platformServices', 1),
      lineOf('database', database),
      lineOf('files', 0.5),
      lineOf('sharedAws', 3),
    ],
    databaseAndFiles: null,
    total,
    database: detail,
  };
}

async function renderBreakdown(cost: AppCost) {
  await renderInTestApp(
    <TestApiProvider apis={[[translationApiRef, mockApis.translation()]]}>
      <AppCostBreakdown cost={cost} />
    </TestApiProvider>,
  );
}

function rowWith(text: string): HTMLElement {
  return within(screen.getByRole('table'))
    .getByText(text)
    .closest('tr') as HTMLElement;
}

function databaseButton() {
  return screen.getByRole('button', { name: 'Database' });
}

describe('owner receipt', () => {
  it('shows each group subtotal and each line amount', async () => {
    await renderBreakdown(costWith(9.5, DETAIL));

    expect(
      within(rowWith('Running your app')).getByText('$13.00'),
    ).toBeInTheDocument();
    expect(
      within(rowWith('Your data')).getByText('$10.00'),
    ).toBeInTheDocument();
    expect(
      within(rowWith('Shared platform')).getByText('$3.00'),
    ).toBeInTheDocument();
    expect(within(rowWith('Database')).getByText('$9.50')).toBeInTheDocument();
    expect(within(rowWith('Files')).getByText('$0.50')).toBeInTheDocument();
  });

  it('shows each group and line share of the total as text', async () => {
    await renderBreakdown(costWith(9.5, DETAIL));

    expect(
      within(rowWith('Running your app')).getByText('50%'),
    ).toBeInTheDocument();
    expect(within(rowWith('Your data')).getByText('38.5%')).toBeInTheDocument();
    expect(within(rowWith('Database')).getByText('36.5%')).toBeInTheDocument();
    expect(within(rowWith('Files')).getByText('1.9%')).toBeInTheDocument();
    expect(
      within(rowWith('Shared platform')).getByText('11.5%'),
    ).toBeInTheDocument();
  });

  it('hides the share column when one line is unmeasured', async () => {
    await renderBreakdown(costWith(null, null, null));

    expect(
      screen.queryByRole('columnheader', { name: 'Share' }),
    ).not.toBeInTheDocument();
    expect(screen.queryByText(/%/)).not.toBeInTheDocument();
    expect(
      screen.getByRole('columnheader', { name: 'Amount' }),
    ).toBeInTheDocument();
  });

  it('hides the shares when the total is zero', async () => {
    await renderBreakdown(costWith(9.5, DETAIL, 0));

    expect(
      screen.queryByRole('columnheader', { name: 'Share' }),
    ).not.toBeInTheDocument();
    expect(screen.queryByText('50%')).not.toBeInTheDocument();
  });

  it('keeps the database collapsed by default and shows its two rows when opened', async () => {
    await renderBreakdown(costWith(9.5, DETAIL));

    expect(databaseButton()).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByText('Server')).not.toBeInTheDocument();
    expect(screen.queryByText('Data')).not.toBeInTheDocument();

    fireEvent.click(databaseButton());

    expect(databaseButton()).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByText('Server')).toBeVisible();
    expect(screen.getByText('Data')).toBeVisible();
  });

  it('shows the server and data amounts with their notes in the same amount column', async () => {
    await renderBreakdown(costWith(9.5, DETAIL));

    fireEvent.click(databaseButton());

    expect(within(rowWith('Server')).getByText('$6.00')).toBeInTheDocument();
    expect(
      within(rowWith('Server')).getByText(
        "Your app averaged 0.12 active sessions, 6% of the server's capacity.",
      ),
    ).toBeInTheDocument();
    expect(within(rowWith('Data')).getByText('$2.40')).toBeInTheDocument();
    expect(
      within(rowWith('Data')).getByText("Your app's database: 2.1 GiB."),
    ).toBeInTheDocument();
  });

  it('shows the server and data amounts without a server note when the share and sessions are left out', async () => {
    const ownerDetail: AppDatabaseDetail = {
      server: DETAIL.server,
      idle: DETAIL.idle,
      data: DETAIL.data,
      sizeBytes: DETAIL.sizeBytes,
    };
    await renderBreakdown(costWith(9.5, ownerDetail));

    fireEvent.click(databaseButton());

    expect(within(rowWith('Server')).getByText('$6.00')).toBeInTheDocument();
    expect(
      within(rowWith('Server')).queryByText(/active sessions|capacity/),
    ).not.toBeInTheDocument();
    expect(within(rowWith('Data')).getByText('$2.40')).toBeInTheDocument();
    expect(
      within(rowWith('Data')).getByText("Your app's database: 2.1 GiB."),
    ).toBeInTheDocument();
    expect(screen.queryByText(/NaN|undefined/)).not.toBeInTheDocument();
  });

  it('shows no idle figure and no database details toggle', async () => {
    await renderBreakdown(costWith(9.5, DETAIL));

    fireEvent.click(databaseButton());

    expect(screen.queryByText('Database details')).not.toBeInTheDocument();
    expect(screen.queryByText('$1.10')).not.toBeInTheDocument();
    expect(
      within(rowWith('Server')).queryByText(/idle/i),
    ).not.toBeInTheDocument();
  });

  it('puts the note on what changes the amount in the database help, not under the rows', async () => {
    await renderBreakdown(costWith(9.5, DETAIL));
    const note = /What changes this amount/;

    expect(screen.queryByText(note)).not.toBeInTheDocument();

    fireEvent.click(
      screen.getByRole('button', { name: 'How Database is calculated' }),
    );

    expect(screen.getByText(note)).toBeInTheDocument();
  });

  it('shows the database as a plain line, with no disclosure, when its detail is missing', async () => {
    await renderBreakdown(costWith(9.5, undefined as unknown as null));

    expect(
      screen.queryByRole('button', { name: 'Database' }),
    ).not.toBeInTheDocument();
    expect(within(rowWith('Database')).getByText('$9.50')).toBeInTheDocument();
    expect(screen.queryByText('Server')).not.toBeInTheDocument();
  });
});
