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

  it.each([
    ['the cluster', { clusterDays: 26, databaseDays: 30, filesDays: 30 }],
    ['the database', { clusterDays: 30, databaseDays: 15, filesDays: 30 }],
    ['the files', { clusterDays: 30, databaseDays: 30, filesDays: 16 }],
  ])(
    'says how many days each source measured when only %s missed some',
    async (_source, days) => {
      await renderHero(costWith(13.47, 26.55, { periodDays: 30, ...days }));
      expect(
        screen.getByText(
          `Days measured out of the 30 of the period: cluster ${days.clusterDays}, database ${days.databaseDays}, files ${days.filesDays}.`,
        ),
      ).toBeInTheDocument();
    },
  );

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

  it('says how many hours of database use were measured when every day has data but some hours do not', async () => {
    await renderHero(
      costWith(13.47, 26.55, {
        periodDays: 30,
        clusterDays: 30,
        databaseDays: 30,
        databaseLoadHours: 547,
        filesDays: 30,
      }),
    );

    expect(
      screen.getByText(
        'Database use was measured in 547 of the 720 hours of its days. The other hours take the average.',
      ),
    ).toBeInTheDocument();
    expect(screen.queryByText(/Days measured/)).not.toBeInTheDocument();
  });

  it('shows no share when the total is missing', async () => {
    await renderHero(costWith(13.47, null));

    expect(screen.queryByText(/of the total/)).not.toBeInTheDocument();
  });

  it('says under the total that platform costs are kept out of the app cost', async () => {
    await renderHero(costWith(13.47, 26.55));

    const total = screen.getByText('$26.55');
    const note = screen.getByText(
      'Platform costs (platform services and shared AWS) are kept in their own line in the admin view, not in your app’s cost.',
    );
    expect(
      total.compareDocumentPosition(note) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });
});
