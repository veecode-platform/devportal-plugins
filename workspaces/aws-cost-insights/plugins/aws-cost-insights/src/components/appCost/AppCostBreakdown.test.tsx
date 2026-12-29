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

// Running is 12 and data is 10, so the total is 22.
function costWith(
  database: number | null,
  detail: AppDatabaseDetail | null,
  total: number | null = 22,
): AppCost {
  return {
    app: 'app-a',
    month: '2026-11',
    currency: 'USD',
    lines: [
      lineOf('clusterDirect', 10),
      lineOf('idle', 2),
      lineOf('database', database),
      lineOf('files', 0.5),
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
  it('shows each group subtotal, line amount and share of the total', async () => {
    await renderBreakdown(costWith(9.5, DETAIL));

    const figures: Array<[string, string, string]> = [
      ['Running your app', '$12.00', '54.5%'],
      ['Your data', '$10.00', '45.5%'],
      ['Database', '$9.50', '43.2%'],
      ['Files', '$0.50', '2.3%'],
    ];
    figures.forEach(([label, amount, share]) => {
      expect(within(rowWith(label)).getByText(amount)).toBeInTheDocument();
      expect(within(rowWith(label)).getByText(share)).toBeInTheDocument();
    });
  });

  it('has only the running and data groups, with no platform or shared AWS line', async () => {
    await renderBreakdown(costWith(9.5, DETAIL));

    expect(
      screen.queryByText(/Shared platform|platform services|shared AWS/i),
    ).not.toBeInTheDocument();
    expect(screen.getByText('Running your app')).toBeInTheDocument();
    expect(screen.getByText('Your data')).toBeInTheDocument();
  });

  it.each([
    ['a line is unmeasured', costWith(null, null, null)],
    ['the total is zero', costWith(9.5, DETAIL, 0)],
  ])('hides the share column when %s', async (_, cost) => {
    await renderBreakdown(cost);

    expect(
      screen.queryByRole('columnheader', { name: 'Share' }),
    ).not.toBeInTheDocument();
    expect(screen.queryByText(/%/)).not.toBeInTheDocument();
    expect(
      screen.getByRole('columnheader', { name: 'Amount' }),
    ).toBeInTheDocument();
  });

  it('keeps the database collapsed until opened, then shows its server and data rows that add up to the line, with notes and no idle figure', async () => {
    await renderBreakdown(costWith(9.5, DETAIL));

    expect(databaseButton()).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByText('Server')).not.toBeInTheDocument();
    expect(screen.queryByText('Data')).not.toBeInTheDocument();

    fireEvent.click(databaseButton());

    expect(databaseButton()).toHaveAttribute('aria-expanded', 'true');
    expect(within(rowWith('Server')).getByText('$7.10')).toBeInTheDocument();
    expect(
      within(rowWith('Server')).getByText(
        "Your app averaged 0.12 active sessions, 6% of the server's capacity.",
      ),
    ).toBeInTheDocument();
    expect(within(rowWith('Data')).getByText('$2.40')).toBeInTheDocument();
    expect(
      within(rowWith('Data')).getByText("Your app's database: 2.1 GiB."),
    ).toBeInTheDocument();
    expect(screen.queryByText('Database details')).not.toBeInTheDocument();
    expect(screen.queryByText('$1.10')).not.toBeInTheDocument();
    expect(
      within(rowWith('Server')).queryByText(/idle/i),
    ).not.toBeInTheDocument();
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

    expect(within(rowWith('Server')).getByText('$7.10')).toBeInTheDocument();
    expect(
      within(rowWith('Server')).queryByText(/active sessions|capacity/),
    ).not.toBeInTheDocument();
    expect(within(rowWith('Data')).getByText('$2.40')).toBeInTheDocument();
    expect(
      within(rowWith('Data')).getByText("Your app's database: 2.1 GiB."),
    ).toBeInTheDocument();
    expect(screen.queryByText(/NaN|undefined/)).not.toBeInTheDocument();
  });

  it('puts the note on what changes the amount in the database help, not under the rows', async () => {
    await renderBreakdown(costWith(9.5, DETAIL));
    const note = /This amount depends on/;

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
