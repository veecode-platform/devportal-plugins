import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { translationApiRef } from '@backstage/core-plugin-api/alpha';
import {
  mockApis,
  renderInTestApp,
  TestApiProvider,
} from '@backstage/test-utils';
import type {
  Bucket,
  BuiltinMeasureDefinition,
  Comparison,
  HeadlineResult,
  MeasureCategory,
  MeasureReading,
  PillarView,
  ValueOverview,
} from '@veecode-platform/backstage-plugin-platform-value-common';
import { TrendCard } from './TrendCard';

const PERIOD = { from: '2026-11-18', to: '2026-12-15' };
const LEGEND_WEEK =
  'A week cut by the period, still running, or only partly collected is dashed. A week without collection is blank, never zero.';
const LEGEND_DAY =
  'Today, still running, is dashed. A day without collection is blank, never zero.';

const timeSaved: BuiltinMeasureDefinition = {
  origin: 'builtin',
  id: 'time-saved',
  category: 'time-saved',
  kind: 'estimated',
  unit: 'hours',
  aggregation: 'sum',
  source: 'scaffolder',
};

const templateRuns: BuiltinMeasureDefinition = {
  origin: 'builtin',
  id: 'template-runs',
  category: 'queue-avoided',
  kind: 'measured',
  unit: 'count',
  aggregation: 'sum',
  source: 'scaffolder',
};

const NO_COMPARISON: Comparison = {
  status: 'unavailable',
  reason: 'previous-incomplete',
  current: PERIOD,
  previous: PERIOD,
};

const ok = (value: number): MeasureReading => ({ status: 'ok', value });
const notCollected: MeasureReading = {
  status: 'no-data',
  reason: 'not-collected',
};

function bucket(
  from: string,
  to: string,
  reading: MeasureReading,
  overrides: Partial<Bucket> = {},
): Bucket {
  return {
    from,
    to,
    reading,
    collectedDays: 7,
    days: 7,
    state: 'complete',
    clipped: false,
    inProgress: false,
    ...overrides,
  };
}

function weeklyBuckets(): Bucket[] {
  return [
    bucket('2026-11-18', '2026-11-22', ok(60), {
      collectedDays: 5,
      days: 5,
      state: 'partial',
      clipped: true,
    }),
    bucket('2026-11-23', '2026-11-29', ok(120)),
    bucket('2026-11-30', '2026-12-06', notCollected, {
      collectedDays: 0,
      state: 'not-collected',
    }),
    bucket('2026-12-07', '2026-12-13', ok(0)),
    bucket('2026-12-14', '2026-12-15', ok(30), {
      collectedDays: 1,
      days: 2,
      state: 'partial',
      clipped: true,
      inProgress: true,
    }),
  ];
}

function dailyBucket(date: string, reading: MeasureReading): Bucket {
  return bucket(date, date, reading, { collectedDays: 1, days: 1 });
}

function headline(
  measure: BuiltinMeasureDefinition,
  buckets: Bucket[],
): HeadlineResult {
  return {
    measure,
    period: { reading: ok(210), collectedDays: 26, days: 28 },
    comparison: NO_COMPARISON,
    buckets,
  };
}

function notConnectedPillar(pillar: MeasureCategory): PillarView {
  return { pillar, state: 'not-connected', reason: 'no-measure', measures: [] };
}

function overviewWith({
  buckets = weeklyBuckets(),
  granularity = 'week',
}: {
  buckets?: Bucket[];
  granularity?: ValueOverview['granularity'];
} = {}): ValueOverview {
  const pillars: PillarView[] = [
    {
      pillar: 'time-saved',
      state: 'connected',
      headline: headline(timeSaved, buckets),
      supporting: [],
      more: [],
    },
    {
      pillar: 'queue-avoided',
      state: 'connected',
      headline: headline(templateRuns, [
        bucket('2026-11-23', '2026-11-29', ok(2)),
      ]),
      supporting: [],
      more: [],
    },
    notConnectedPillar('loss-avoided'),
    notConnectedPillar('adoption'),
  ];
  return {
    period: PERIOD,
    today: '2026-12-15',
    timeZone: 'UTC',
    granularity,
    pillars,
    templates: [],
    rules: { excludedGroups: [], excludedUsers: [] },
    collection: {
      state: 'up-to-date',
      configuredSources: 1,
      totalSources: 2,
      sources: [],
    },
  };
}

async function renderTrend({
  overview = overviewWith(),
  selected = 'time-saved',
  onSelect = jest.fn(),
}: {
  overview?: ValueOverview;
  selected?: MeasureCategory;
  onSelect?: (pillar: MeasureCategory) => void;
} = {}) {
  await renderInTestApp(
    <TestApiProvider apis={[[translationApiRef, mockApis.translation()]]}>
      <TrendCard overview={overview} selected={selected} onSelect={onSelect} />
    </TestApiProvider>,
  );
  return { onSelect };
}

describe('TrendCard', () => {
  it('draws one bar for each ok week and leaves the weeks without a value blank', async () => {
    await renderTrend();

    expect(screen.getAllByTestId('trend-bar')).toHaveLength(4);
    expect(screen.getByText('Not collected')).toBeInTheDocument();
  });

  it('labels a week of ok zero with 0 h on the baseline, next to the axis label', async () => {
    await renderTrend();

    expect(screen.getAllByText('0 h')).toHaveLength(2);
  });

  it('dashes the bars of weeks cut short or still running and keeps complete weeks solid', async () => {
    await renderTrend();

    const dashed = screen
      .getAllByTestId('trend-bar')
      .map(bar => bar.hasAttribute('stroke-dasharray'));
    expect(dashed).toEqual([true, false, false, true]);
  });

  it('ends the value axis at a rounded maximum', async () => {
    await renderTrend();

    expect(screen.getByText('120 h')).toBeInTheDocument();
    expect(screen.getByText('60 h')).toBeInTheDocument();
  });

  it('names the notes of a cut, still running week in its label', async () => {
    await renderTrend();

    expect(
      screen.getByRole('img', { name: /Still running/ }),
    ).toHaveAccessibleName(
      '14 Dec to 15 Dec. 30 h. Week cut by the period. Still running. 1 of 2 days collected',
    );
  });

  it('names the reason for a week without collection in its label', async () => {
    await renderTrend();

    expect(
      screen.getByRole('img', { name: /Not collected/ }),
    ).toHaveAccessibleName(
      '30 Nov to 6 Dec. Not collected. 0 of 7 days collected',
    );
  });

  it('shows the notes of a week when it is hovered', async () => {
    await renderTrend();

    await userEvent.hover(screen.getByRole('img', { name: /Still running/ }));

    expect(await screen.findByRole('tooltip')).toHaveTextContent(
      '1 of 2 days collected',
    );
  });

  it('shows a reading that could not be read in place of a bar', async () => {
    await renderTrend({
      overview: overviewWith({
        buckets: [
          bucket('2026-11-23', '2026-11-29', ok(120)),
          bucket('2026-11-30', '2026-12-06', {
            status: 'error',
            message: 'timeout',
          }),
        ],
      }),
    });

    expect(screen.getAllByTestId('trend-bar')).toHaveLength(1);
    expect(screen.getByText('Could not read')).toBeInTheDocument();
  });

  it('lists every week with its note when shown as a table', async () => {
    await renderTrend();

    await userEvent.click(
      screen.getByRole('button', { name: 'Show as table' }),
    );

    const table = screen.getByRole('table');
    expect(within(table).getAllByRole('row')).toHaveLength(6);
    const gapRow = within(table)
      .getByRole('cell', { name: '0 of 7 days collected' })
      .closest('tr');
    expect(gapRow).toHaveTextContent('Not collected');
    expect(
      within(table).getByRole('cell', { name: /1 of 2 days collected/ }),
    ).toBeInTheDocument();
    expect(within(table).getAllByText(/days collected/)).toHaveLength(2);
    expect(screen.queryAllByTestId('trend-bar')).toHaveLength(0);
    expect(
      screen.getByRole('button', { name: 'Show as chart' }),
    ).toBeInTheDocument();
  });

  it.each<[ValueOverview['granularity'], Bucket[], string, string]>([
    ['week', weeklyBuckets(), 'Time saved per week', LEGEND_WEEK],
    [
      'day',
      [
        dailyBucket('2026-12-13', ok(3)),
        dailyBucket('2026-12-14', notCollected),
        dailyBucket('2026-12-15', ok(4)),
      ],
      'Time saved per day',
      LEGEND_DAY,
    ],
  ])(
    'titles a %s chart and explains its marks',
    async (granularity, buckets, heading, legend) => {
      await renderTrend({ overview: overviewWith({ granularity, buckets }) });

      expect(
        screen.getByRole('heading', { name: heading }),
      ).toBeInTheDocument();
      expect(screen.getByText(legend)).toBeInTheDocument();
    },
  );

  it('shows the selected pillar as the selected tab', async () => {
    await renderTrend({ selected: 'time-saved' });

    expect(screen.getByRole('tab', { name: 'Time saved' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
  });

  it('calls onSelect with the pillar of the tab that was picked', async () => {
    const { onSelect } = await renderTrend();

    await userEvent.click(screen.getByRole('tab', { name: 'Queue avoided' }));

    expect(onSelect).toHaveBeenCalledWith('queue-avoided');
  });

  it('shows the source is not connected in place of a chart for a pillar without one', async () => {
    await renderTrend({ selected: 'loss-avoided' });

    expect(screen.getByText('Source not connected')).toBeInTheDocument();
    expect(
      screen.getByText(/No source measures this pillar yet/),
    ).toBeInTheDocument();
    expect(screen.queryAllByTestId('trend-bar')).toHaveLength(0);
    expect(
      screen.queryByRole('button', { name: 'Show as table' }),
    ).not.toBeInTheDocument();
  });
});
