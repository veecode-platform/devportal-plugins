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
  coverage?: AppCost['coverage'],
): AppCost {
  return {
    app: 'app-a',
    month: '2026-11',
    currency: 'USD',
    coverage,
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

  it('says how many days each source measured when one missed some, even with every cluster day', async () => {
    await renderHero(
      costWith(13.47, 26.55, {
        periodDays: 30,
        clusterDays: 30,
        databaseDays: 15,
        filesDays: 16,
      }),
    );
    expect(
      screen.getByText(
        'Days measured out of the 30 of the period: cluster 30, database 15, files 16.',
      ),
    ).toBeInTheDocument();
  });

  it('shows no coverage note when every source measured every day', async () => {
    await renderHero(
      costWith(13.47, 26.55, {
        periodDays: 30,
        clusterDays: 30,
        databaseDays: 30,
        filesDays: 30,
      }),
    );
    expect(screen.queryByText(/Days measured/)).not.toBeInTheDocument();
  });

  it('shows no share when the total is missing', async () => {
    await renderHero(costWith(13.47, null));

    expect(screen.queryByText(/of the total/)).not.toBeInTheDocument();
  });
});
