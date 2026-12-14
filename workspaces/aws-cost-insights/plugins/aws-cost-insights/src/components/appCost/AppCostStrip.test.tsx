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

// Running is 13, data is 10 and shared is 3, so the total is 26.
function costWith(database: number | null, total: number | null = 26): AppCost {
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
    expect(screen.getByText('$13.00')).toBeInTheDocument();
    expect(screen.getByText('50%')).toBeInTheDocument();
    expect(screen.getByText('Your data')).toBeInTheDocument();
    expect(screen.getByText('$10.00')).toBeInTheDocument();
    expect(screen.getByText('38.5%')).toBeInTheDocument();
    expect(screen.getByText('Shared platform')).toBeInTheDocument();
    expect(screen.getByText('$3.00')).toBeInTheDocument();
    expect(screen.getByText('11.5%')).toBeInTheDocument();
  });

  it('shows nothing when one line is unmeasured', async () => {
    await renderStrip(costWith(null, null));

    expect(screen.queryByText('Running your app')).not.toBeInTheDocument();
    expect(screen.queryByText(/%/)).not.toBeInTheDocument();
  });

  it('shows nothing when the total is zero', async () => {
    await renderStrip(costWith(9.5, 0));

    expect(screen.queryByText('Your data')).not.toBeInTheDocument();
    expect(screen.queryByText(/%/)).not.toBeInTheDocument();
  });
});
