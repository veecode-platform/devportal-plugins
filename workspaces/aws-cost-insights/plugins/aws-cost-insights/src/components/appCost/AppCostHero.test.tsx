import { screen } from '@testing-library/react';
import {
  renderInTestApp,
  TestApiProvider,
  mockApis,
} from '@backstage/test-utils';
import { translationApiRef } from '@backstage/core-plugin-api/alpha';
import { AppCost } from '../../api/CostPerAppClient';
import { AppCostHero } from './AppCostHero';

function costWith(
  databaseAndFiles: number | null,
  total: number | null,
): AppCost {
  return {
    app: 'app-a',
    month: '2026-11',
    currency: 'USD',
    lines: [],
    databaseAndFiles,
    total,
    database: null,
  };
}

async function renderHero(cost: AppCost) {
  await renderInTestApp(
    <TestApiProvider apis={[[translationApiRef, mockApis.translation()]]}>
      <AppCostHero
        entityRef={{ namespace: 'default', kind: 'Component', name: 'app-a' }}
        month="2026-11"
        cost={cost}
        isOpen
      />
    </TestApiProvider>,
  );
}

describe('owner hero', () => {
  it('shows the database and files share of the total under their amount', async () => {
    await renderHero(costWith(13.47, 26.55));

    expect(screen.getByText('50.7% of the total')).toBeInTheDocument();
  });

  it('shows no share when the total is missing', async () => {
    await renderHero(costWith(13.47, null));

    expect(screen.queryByText(/of the total/)).not.toBeInTheDocument();
  });
});
