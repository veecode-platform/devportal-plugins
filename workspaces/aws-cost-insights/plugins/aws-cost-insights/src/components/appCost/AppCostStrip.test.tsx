import { screen } from '@testing-library/react';
import {
  renderInTestApp,
  TestApiProvider,
  mockApis,
} from '@backstage/test-utils';
import { translationApiRef } from '@backstage/core-plugin-api/alpha';
import {
  AppCost,
  AppLine,
  CostPerAppLineKey,
} from '../../api/CostPerAppClient';
import { AppCostStrip } from './AppCostStrip';

function lineOf(key: CostPerAppLineKey, amount: number | null): AppLine {
  const base = { key, label: key, source: 'opencost', split: 'direct' };
  return amount === null
    ? { ...base, status: 'unavailable', amount: null }
    : { ...base, status: 'ok', amount };
}

// Running is 12 and data is 10, so the total is 22.
function costWith(database: number | null, total: number | null = 22): AppCost {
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
    database: null,
  };
}

async function renderStrip(cost: AppCost) {
  await renderInTestApp(
    <TestApiProvider apis={[[translationApiRef, mockApis.translation()]]}>
      <AppCostStrip cost={cost} />
    </TestApiProvider>,
  );
}

describe('owner cost strip', () => {
  it('lists each group with its amount and share of the total', async () => {
    await renderStrip(costWith(9.5));

    expect(screen.getByText('Running your app')).toBeInTheDocument();
    expect(screen.getByText('$12.00')).toBeInTheDocument();
    expect(screen.getByText('54.5%')).toBeInTheDocument();
    expect(screen.getByText('Your data')).toBeInTheDocument();
    expect(screen.getByText('$10.00')).toBeInTheDocument();
    expect(screen.getByText('45.5%')).toBeInTheDocument();
  });

  it('has no shared platform group', async () => {
    await renderStrip(costWith(9.5));

    expect(screen.queryByText('Shared platform')).not.toBeInTheDocument();
    expect(screen.queryByText('$3.00')).not.toBeInTheDocument();
  });

  it.each([
    ['one line is unmeasured', costWith(null, null)],
    ['the total is zero', costWith(9.5, 0)],
  ])('shows nothing when %s', async (_, cost) => {
    await renderStrip(cost);

    expect(screen.queryByText('Your data')).not.toBeInTheDocument();
    expect(screen.queryByText(/%/)).not.toBeInTheDocument();
  });
});
