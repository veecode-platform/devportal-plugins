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
  it('shows each group subtotal, line amount and share of the total', async () => {
    await renderBreakdown(costWith(9.5, DETAIL));

    const figures: Array<[string, string, string]> = [
      ['Running your app', '$13.00', '50%'],
      ['Your data', '$10.00', '38.5%'],
      ['Shared platform', '$3.00', '11.5%'],
      ['Database', '$9.50', '36.5%'],
      ['Files', '$0.50', '1.9%'],
    ];
    figures.forEach(([label, amount, share]) => {
      expect(within(rowWith(label)).getByText(amount)).toBeInTheDocument();
      expect(within(rowWith(label)).getByText(share)).toBeInTheDocument();
    });
  });

  it('hides the share column when a line is unmeasured', async () => {
    await renderBreakdown(costWith(null, null, null));

    expect(screen.queryByRole('columnheader', { name: 'Share' })).toBeNull();
    expect(screen.queryByText(/%/)).toBeNull();
    expect(
      screen.getByRole('columnheader', { name: 'Amount' }),
    ).toBeInTheDocument();
  });

  it('keeps the database collapsed until opened, then shows its server and data rows with no idle figure', async () => {
    await renderBreakdown(costWith(9.5, DETAIL));

    expect(databaseButton()).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByText('Server')).toBeNull();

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
    expect(screen.queryByText('$1.10')).toBeNull();
  });

  it('shows the server amount without a server note when the share and sessions are left out', async () => {
    const { server, idle, data, sizeBytes } = DETAIL;
    await renderBreakdown(costWith(9.5, { server, idle, data, sizeBytes }));

    fireEvent.click(databaseButton());

    expect(within(rowWith('Server')).getByText('$6.00')).toBeInTheDocument();
    expect(
      within(rowWith('Server')).queryByText(/active sessions|capacity/),
    ).toBeNull();
    expect(screen.queryByText(/NaN|undefined/)).toBeNull();
  });

  it('shows the database as a plain line, with no disclosure, when its detail is missing', async () => {
    await renderBreakdown(costWith(9.5, undefined as unknown as null));

    expect(screen.queryByRole('button', { name: 'Database' })).toBeNull();
    expect(within(rowWith('Database')).getByText('$9.50')).toBeInTheDocument();
  });
});
