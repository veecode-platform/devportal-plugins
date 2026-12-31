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
  ConfiguredMeasureDefinition,
  HeadlineResult,
  MeasureCategory,
  MeasureDefinition,
  MeasureReading,
  MeasureResult,
  PillarView,
} from '@veecode-platform/backstage-plugin-platform-value-common';
import { PillarCards } from './PillarCards';

const CURRENT = { from: '2026-11-18', to: '2026-12-14' };
const PREVIOUS = { from: '2026-10-21', to: '2026-11-17' };
const WINDOWS =
  '18 Nov to 14 Dec against 21 Oct to 17 Nov. Today is left out because it is still running.';
const CURRENT_INCOMPLETE = 'Some days of this period were not collected.';
const COLLECTED = { collectedDays: 28, days: 28 };

const ok = (value: number, outOf?: number): MeasureReading =>
  outOf === undefined
    ? { status: 'ok', value }
    : { status: 'ok', value, outOf };

const TIME_SAVED: BuiltinMeasureDefinition = {
  origin: 'builtin',
  id: 'time-saved',
  source: 'scaffolder',
  category: 'time-saved',
  kind: 'estimated',
  unit: 'hours',
  aggregation: 'sum',
};

const RUNS_WITHOUT_ESTIMATE: BuiltinMeasureDefinition = {
  origin: 'builtin',
  id: 'runs-without-estimate',
  source: 'scaffolder',
  category: 'time-saved',
  kind: 'measured',
  unit: 'count',
  aggregation: 'sum',
};

const TEMPLATE_RUNS: BuiltinMeasureDefinition = {
  origin: 'builtin',
  id: 'template-runs',
  source: 'scaffolder',
  category: 'queue-avoided',
  kind: 'measured',
  unit: 'count',
  aggregation: 'sum',
};

const RUN_DURATION: BuiltinMeasureDefinition = {
  origin: 'builtin',
  id: 'run-duration',
  source: 'scaffolder',
  category: 'queue-avoided',
  kind: 'measured',
  unit: 'minutes',
  aggregation: 'median',
};

const TEMPLATE_USERS: BuiltinMeasureDefinition = {
  origin: 'builtin',
  id: 'template-users',
  source: 'scaffolder',
  category: 'adoption',
  kind: 'measured',
  unit: 'people',
  aggregation: 'distinct',
};

const SPEND_AVOIDED: ConfiguredMeasureDefinition = {
  origin: 'configured',
  id: 'spend-avoided',
  title: 'Spend avoided',
  source: 'prometheus',
  category: 'loss-avoided',
  kind: 'measured',
  unit: 'usd',
  aggregation: 'sum',
};

const PIPELINE_HOURS: ConfiguredMeasureDefinition = {
  origin: 'configured',
  id: 'pipeline-hours',
  title: 'Pipeline hours',
  description: 'Hours of manual release steps the pipelines ran.',
  source: 'prometheus',
  category: 'time-saved',
  kind: 'measured',
  unit: 'hours',
  aggregation: 'sum',
};

const REQUESTS_SERVED: ConfiguredMeasureDefinition = {
  origin: 'configured',
  id: 'requests-served',
  title: 'Requests served',
  description: 'Requests that the self-service API answered.',
  source: 'prometheus',
  category: 'queue-avoided',
  kind: 'measured',
  unit: 'count',
  aggregation: 'sum',
};

function measured(
  measure: MeasureDefinition,
  reading: MeasureReading,
): MeasureResult {
  return { measure, period: { reading, ...COLLECTED } };
}

function week(from: string, to: string, reading: MeasureReading): Bucket {
  const collected = reading.status === 'ok';
  return {
    from,
    to,
    reading,
    collectedDays: collected ? 7 : 0,
    days: 7,
    state: collected ? 'complete' : 'not-collected',
    clipped: false,
    inProgress: false,
  };
}

const TREND: Bucket[] = [
  week('2026-11-02', '2026-11-08', ok(60)),
  week('2026-11-09', '2026-11-15', ok(72)),
  week('2026-11-16', '2026-11-22', ok(80)),
  week('2026-11-23', '2026-11-29', ok(74)),
];

const UP_BY_RATIO: Comparison = {
  status: 'ok',
  current: CURRENT,
  previous: PREVIOUS,
  currentValue: 274,
  previousValue: 200,
  delta: 74,
  ratio: 0.37,
};

const DOWN_BY_RATIO: Comparison = {
  status: 'ok',
  current: CURRENT,
  previous: PREVIOUS,
  currentValue: 176,
  previousValue: 200,
  delta: -24,
  ratio: -0.12,
};

const UP_WITHOUT_RATIO: Comparison = {
  status: 'ok',
  current: CURRENT,
  previous: PREVIOUS,
  currentValue: 42,
  previousValue: 0,
  delta: 42,
};

const CURRENT_INCOMPLETE_COMPARISON: Comparison = {
  status: 'unavailable',
  reason: 'current-incomplete',
  current: CURRENT,
  previous: PREVIOUS,
};

const NO_VALUE_COMPARISON: Comparison = {
  status: 'unavailable',
  reason: 'no-value',
  current: CURRENT,
  previous: PREVIOUS,
};

function headlineOf(
  measure: MeasureDefinition,
  reading: MeasureReading,
  comparison: Comparison,
  buckets: Bucket[] = TREND,
): HeadlineResult {
  return { ...measured(measure, reading), comparison, buckets };
}

function connected(
  pillar: MeasureCategory,
  headline: HeadlineResult,
  supporting: MeasureResult[] = [],
): PillarView {
  return { pillar, state: 'connected', headline, supporting, more: [] };
}

const TIME_SAVED_CARD = connected(
  'time-saved',
  headlineOf(TIME_SAVED, ok(274), UP_BY_RATIO),
  [measured(RUNS_WITHOUT_ESTIMATE, ok(3, 12))],
);

const QUEUE_CARD = connected(
  'queue-avoided',
  headlineOf(TEMPLATE_RUNS, ok(42), UP_WITHOUT_RATIO),
);

const ADOPTION_CARD = connected(
  'adoption',
  headlineOf(TEMPLATE_USERS, ok(18), DOWN_BY_RATIO),
);

const LOSS_NO_MEASURE: PillarView = {
  pillar: 'loss-avoided',
  state: 'not-connected',
  reason: 'no-measure',
  measures: [],
};

const LOSS_SOURCE_NOT_CONFIGURED: PillarView = {
  pillar: 'loss-avoided',
  state: 'not-connected',
  reason: 'source-not-configured',
  measures: [
    measured(SPEND_AVOIDED, {
      status: 'no-data',
      reason: 'source-not-configured',
    }),
  ],
};

const ALL_PILLARS: PillarView[] = [
  ADOPTION_CARD,
  LOSS_NO_MEASURE,
  QUEUE_CARD,
  TIME_SAVED_CARD,
];

async function renderCards({
  pillars = ALL_PILLARS,
  selected = 'time-saved',
  onSelect = jest.fn(),
}: {
  pillars?: PillarView[];
  selected?: MeasureCategory;
  onSelect?: (category: MeasureCategory) => void;
} = {}) {
  await renderInTestApp(
    <TestApiProvider apis={[[translationApiRef, mockApis.translation()]]}>
      <PillarCards pillars={pillars} selected={selected} onSelect={onSelect} />
    </TestApiProvider>,
  );
  return { onSelect };
}

describe('PillarCards', () => {
  it('shows the four pillars in pillar order, each with its headline value and badge', async () => {
    await renderCards();

    const cards = screen.getAllByRole('button');
    expect(cards).toHaveLength(4);
    expect(within(cards[0]).getByText('Time saved')).toBeInTheDocument();
    expect(within(cards[1]).getByText('Queue avoided')).toBeInTheDocument();
    expect(within(cards[2]).getByText('Loss avoided')).toBeInTheDocument();
    expect(within(cards[3]).getByText('Adoption')).toBeInTheDocument();

    expect(within(cards[0]).getByText('274 h')).toBeInTheDocument();
    expect(within(cards[0]).getByText('Estimated')).toBeInTheDocument();
    expect(within(cards[1]).getByText('42')).toBeInTheDocument();
    expect(within(cards[1]).getByText('Measured')).toBeInTheDocument();
    expect(within(cards[3]).getByText('18 people')).toBeInTheDocument();
    expect(within(cards[3]).getByText('Measured')).toBeInTheDocument();
  });

  it('defines each pillar by what its measures count', async () => {
    await renderCards();

    const [, queue, loss, adoption] = screen.getAllByRole('button');
    expect(
      within(queue).getByText(
        'Completed template runs that count in the period.',
      ),
    ).toBeInTheDocument();
    expect(within(queue).getByText('completed runs')).toBeInTheDocument();
    expect(
      within(loss).getByText(
        'What the connected sources measure as loss avoided.',
      ),
    ).toBeInTheDocument();
    expect(
      within(adoption).getByText(
        'Use of the platform in the period, as the measures count it.',
      ),
    ).toBeInTheDocument();
  });

  describe.each<{
    title: string;
    measure: ConfiguredMeasureDefinition;
    definition: RegExp;
  }>([
    {
      title: 'Time saved',
      measure: PIPELINE_HOURS,
      definition: /the templates replaced/,
    },
    {
      title: 'Queue avoided',
      measure: REQUESTS_SERVED,
      definition: /Completed template runs/,
    },
  ])('$title with a configured headline', ({ title, measure, definition }) => {
    const renderHeadline = async (headline: ConfiguredMeasureDefinition) => {
      await renderCards({
        pillars: [
          connected(
            measure.category,
            headlineOf(headline, ok(310), UP_BY_RATIO),
          ),
        ],
      });
      return within(screen.getByRole('button'));
    };

    it('shows the description of the measure as the definition', async () => {
      const card = await renderHeadline(measure);

      expect(card.getByText(title)).toBeInTheDocument();
      expect(card.getByText(measure.description!)).toBeInTheDocument();
      expect(card.queryByText(definition)).not.toBeInTheDocument();
    });

    it('shows no definition when the measure has no description', async () => {
      const card = await renderHeadline({
        ...measure,
        description: undefined,
      });

      expect(card.getByText(measure.title)).toBeInTheDocument();
      expect(card.queryByText(definition)).not.toBeInTheDocument();
    });
  });

  it.each([
    {
      category: 'queue-avoided' as const,
      measure: RUN_DURATION,
      description:
        'Median minutes from starting a run to its completion, over the runs that count.',
      definition: /Completed template runs that count/,
    },
    {
      category: 'time-saved' as const,
      measure: RUNS_WITHOUT_ESTIMATE,
      description:
        'Runs that count whose template had no time estimate, out of all runs that count.',
      definition: /the templates replaced/,
    },
  ])(
    'defines $category by its headline when that is $measure.id',
    async ({ category, measure, description, definition }) => {
      await renderCards({
        pillars: [
          connected(category, headlineOf(measure, ok(12), UP_BY_RATIO)),
        ],
      });

      const card = within(screen.getByRole('button'));
      expect(card.getByText(description)).toBeInTheDocument();
      expect(card.queryByText(definition)).not.toBeInTheDocument();
    },
  );

  it('keeps the definition of Loss avoided over a configured headline', async () => {
    await renderCards({
      pillars: [
        connected(
          'loss-avoided',
          headlineOf(
            { ...SPEND_AVOIDED, description: 'Spend on idle capacity.' },
            ok(310),
            UP_BY_RATIO,
          ),
        ),
      ],
    });

    expect(
      within(screen.getByRole('button')).getByText(
        'What the connected sources measure as loss avoided.',
      ),
    ).toBeInTheDocument();
  });

  it('shows a pillar with no source as not connected, with no value, change line or badge', async () => {
    await renderCards();

    const card = screen.getAllByRole('button')[2];
    expect(within(card).getByText('Source not connected')).toBeInTheDocument();
    expect(
      within(card).getByText(/No source measures this pillar yet/),
    ).toBeInTheDocument();
    expect(
      within(card).queryByText(/previous period|No comparison/),
    ).not.toBeInTheDocument();
    expect(within(card).queryByText('Measured')).not.toBeInTheDocument();
    expect(within(card).queryByRole('img')).not.toBeInTheDocument();
  });

  it('names the source that is not configured for a pillar whose measures read it', async () => {
    await renderCards({ pillars: [LOSS_SOURCE_NOT_CONFIGURED] });

    const card = screen.getByRole('button');
    expect(
      within(card).getByText(
        'The measures of this pillar read Prometheus, which is not configured.',
      ),
    ).toBeInTheDocument();
  });

  it('shows the reason for a headline without data, never a zero', async () => {
    await renderCards({
      pillars: [
        connected(
          'queue-avoided',
          headlineOf(
            TEMPLATE_RUNS,
            { status: 'no-data', reason: 'not-collected' },
            NO_VALUE_COMPARISON,
            [],
          ),
        ),
      ],
    });

    const card = screen.getByRole('button');
    expect(within(card).getByText('Not collected')).toBeInTheDocument();
    expect(card).not.toHaveTextContent('0');
  });

  it('shows a part of a whole as "x of y"', async () => {
    await renderCards({ pillars: [TIME_SAVED_CARD] });

    const card = screen.getByRole('button');
    expect(within(card).getByText('3 of 12')).toBeInTheDocument();
    expect(
      within(card).getByText('runs without an estimate'),
    ).toBeInTheDocument();
  });

  it.each<{ label: string; pillar: PillarView; text: string }>([
    {
      label: 'a signed percent with an up arrow for a change with a ratio',
      pillar: TIME_SAVED_CARD,
      text: '↑ 37% vs previous period',
    },
    {
      label: 'a signed percent with a down arrow for a change with a ratio',
      pillar: ADOPTION_CARD,
      text: '↓ 12% vs previous period',
    },
    {
      label: 'the signed change in the unit when a change has no ratio',
      pillar: QUEUE_CARD,
      text: '↑ 42 vs previous period',
    },
  ])('shows $label, and the windows in a tooltip', async ({ pillar, text }) => {
    await renderCards({ pillars: [pillar] });

    const card = screen.getByRole('button');
    expect(within(card).getByText(text)).toBeInTheDocument();

    await userEvent.hover(within(card).getByText(text));
    expect(await screen.findByText(WINDOWS)).toBeInTheDocument();
  });

  it('shows No comparison, and the windows and the reason in a tooltip, when a comparison is unavailable', async () => {
    await renderCards({
      pillars: [
        connected(
          'queue-avoided',
          headlineOf(TEMPLATE_RUNS, ok(42), CURRENT_INCOMPLETE_COMPARISON),
        ),
      ],
    });

    const unavailable = within(screen.getByRole('button')).getByText(
      'No comparison',
    );
    await userEvent.hover(unavailable);
    expect(await screen.findByText(WINDOWS)).toBeInTheDocument();
    expect(screen.getByText(CURRENT_INCOMPLETE)).toBeInTheDocument();
  });

  it('marks only the selected card with aria-pressed', async () => {
    await renderCards({ selected: 'queue-avoided' });

    const cards = screen.getAllByRole('button');
    expect(cards[0]).toHaveAttribute('aria-pressed', 'false');
    expect(cards[1]).toHaveAttribute('aria-pressed', 'true');
    expect(cards[2]).toHaveAttribute('aria-pressed', 'false');
    expect(cards[3]).toHaveAttribute('aria-pressed', 'false');
  });

  it('calls onSelect with the pillar of the card that is clicked', async () => {
    const { onSelect } = await renderCards();

    await userEvent.click(screen.getAllByRole('button')[3]);

    expect(onSelect).toHaveBeenCalledWith('adoption');
  });

  it('labels the sparkline of a connected card with its measure', async () => {
    await renderCards({ pillars: [TIME_SAVED_CARD] });

    expect(
      screen.getByRole('img', { name: 'hours saved trend' }),
    ).toBeInTheDocument();
  });
});
