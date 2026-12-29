import { screen } from '@testing-library/react';
import {
  renderInTestApp,
  TestApiProvider,
  mockApis,
} from '@backstage/test-utils';
import { translationApiRef } from '@backstage/core-plugin-api/alpha';
import { AppCost } from '../../api/CostPerAppClient';
import { AppCostHero, AppCostNotes } from './AppCostHero';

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

async function renderNotes(cost: AppCost) {
  await renderInTestApp(
    <TestApiProvider apis={[[translationApiRef, mockApis.translation()]]}>
      <AppCostNotes cost={cost} />
    </TestApiProvider>,
  );
}

async function renderHero(cost: AppCost) {
  await renderInTestApp(
    <TestApiProvider apis={[[translationApiRef, mockApis.translation()]]}>
      <AppCostHero
        month="2026-11"
        cost={cost}
        before={{ status: 'loading' }}
        isOpen
      />
    </TestApiProvider>,
  );
}

describe('owner hero', () => {
  it('shows the total and that the month is not over', async () => {
    await renderHero(costWith(13.47, 26.55));

    expect(screen.getByText('$26.55')).toBeInTheDocument();
    expect(screen.getByText('so far in November 2026')).toBeInTheDocument();
  });

  it('names the lines not measured when there is no total', async () => {
    await renderHero({
      ...costWith(13.47, null),
      lines: [
        {
          key: 'clusterDirect',
          label: 'Cluster direct',
          source: 'opencost',
          split: 'direct',
          status: 'unavailable',
          amount: null,
        },
      ],
    });

    expect(
      screen.getByText('Incomplete: Your app in the cluster not measured'),
    ).toBeInTheDocument();
  });
});

describe('owner notes', () => {
  it.each([
    ['the cluster', { clusterDays: 26, databaseDays: 30, filesDays: 30 }],
    ['the database', { clusterDays: 30, databaseDays: 15, filesDays: 30 }],
    ['the files', { clusterDays: 30, databaseDays: 30, filesDays: 16 }],
  ])(
    'says how many days each source measured when only %s missed some',
    async (_source, days) => {
      await renderNotes(costWith(13.47, 26.55, { periodDays: 30, ...days }));
      expect(
        screen.getByText(
          `Days measured out of the 30 of the period: cluster ${days.clusterDays}, database ${days.databaseDays}, files ${days.filesDays}.`,
        ),
      ).toBeInTheDocument();
    },
  );

  it('shows no coverage note when every source measured every day', async () => {
    await renderNotes(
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
    await renderNotes(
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

  it('says that platform costs are kept out of the app cost', async () => {
    await renderNotes(costWith(13.47, 26.55));

    expect(
      screen.getByText(
        'Platform costs (platform services and shared AWS) are kept in their own line in the admin view, not in your app’s cost.',
      ),
    ).toBeInTheDocument();
  });
});
