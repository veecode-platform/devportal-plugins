import { screen } from '@testing-library/react';
import {
  mockApis,
  renderInTestApp,
  TestApiProvider,
} from '@backstage/test-utils';
import { translationApiRef } from '@backstage/core-plugin-api/alpha';
import type {
  Evaluation,
  HeadlineResult,
  MeasureCategory,
  MeasureDefinition,
  MeasureReading,
  MeasureResult,
  PillarView,
  ValueOverview,
} from '@veecode-platform/backstage-plugin-platform-value-common';
import { HowCalculated } from './HowCalculated';

const PILLAR_ORDER: MeasureCategory[] = [
  'time-saved',
  'queue-avoided',
  'loss-avoided',
  'adoption',
];

const period = { from: '2026-11-18', to: '2026-12-15' };
const previousPeriod = { from: '2026-10-21', to: '2026-11-17' };

const timeSaved: MeasureDefinition = {
  origin: 'builtin',
  id: 'time-saved',
  source: 'scaffolder',
  category: 'time-saved',
  kind: 'estimated',
  unit: 'hours',
  aggregation: 'sum',
};

const templateRuns: MeasureDefinition = {
  origin: 'builtin',
  id: 'template-runs',
  source: 'scaffolder',
  category: 'queue-avoided',
  kind: 'measured',
  unit: 'count',
  aggregation: 'sum',
};

const runDuration: MeasureDefinition = {
  origin: 'builtin',
  id: 'run-duration',
  source: 'scaffolder',
  category: 'queue-avoided',
  kind: 'measured',
  unit: 'minutes',
  aggregation: 'median',
};

const incidentLoss: MeasureDefinition = {
  origin: 'configured',
  id: 'incident-loss',
  title: 'Incident loss',
  description: 'Loss avoided by faster rollbacks.',
  source: 'prometheus',
  category: 'loss-avoided',
  kind: 'measured',
  unit: 'usd',
  aggregation: 'sum',
};

function evaluation(reading: MeasureReading): Evaluation {
  return { reading, collectedDays: 28, days: 28 };
}

function measureResult(measure: MeasureDefinition): MeasureResult {
  return { measure, period: evaluation({ status: 'ok', value: 1 }) };
}

function headlineResult(measure: MeasureDefinition): HeadlineResult {
  return {
    ...measureResult(measure),
    comparison: {
      status: 'unavailable',
      reason: 'no-value',
      current: period,
      previous: previousPeriod,
    },
    buckets: [],
  };
}

function connectedPillar(
  pillar: MeasureCategory,
  headline: MeasureDefinition,
  supporting: MeasureDefinition[] = [],
): PillarView {
  return {
    pillar,
    state: 'connected',
    headline: headlineResult(headline),
    supporting: supporting.map(measureResult),
    more: [],
  };
}

function notConnectedPillar(
  pillar: MeasureCategory,
  reason: 'no-measure' | 'source-not-configured',
  measures: MeasureDefinition[] = [],
): PillarView {
  return {
    pillar,
    state: 'not-connected',
    reason,
    measures: measures.map(measureResult),
  };
}

const DEFAULT_RULES: ValueOverview['rules'] = {
  excludedGroups: ['platform-team', 'qa'],
  excludedUsers: [],
};

function overviewWith(
  pillars: PillarView[],
  rules: ValueOverview['rules'] = DEFAULT_RULES,
): ValueOverview {
  return {
    period,
    today: '2026-12-15',
    timeZone: 'UTC',
    granularity: 'week',
    pillars: PILLAR_ORDER.map(
      pillar =>
        pillars.find(item => item.pillar === pillar) ??
        notConnectedPillar(pillar, 'no-measure'),
    ),
    templates: [],
    rules,
    collection: {
      state: 'up-to-date',
      configuredSources: 1,
      totalSources: 2,
      sources: [],
    },
  };
}

async function renderHow(overview: ValueOverview, selected: MeasureCategory) {
  await renderInTestApp(
    <TestApiProvider apis={[[translationApiRef, mockApis.translation()]]}>
      <HowCalculated overview={overview} selected={selected} />
    </TestApiProvider>,
  );
}

describe('HowCalculated', () => {
  it('names the excluded groups in the time saved rules', async () => {
    await renderHow(
      overviewWith([connectedPillar('time-saved', timeSaved)]),
      'time-saved',
    );

    expect(
      screen.getByRole('heading', { name: 'How it is calculated' }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('heading', { name: 'Time saved' }),
    ).toBeInTheDocument();
    expect(screen.getByText('Estimated')).toBeInTheDocument();
    expect(
      screen.getByText(
        'Failed or cancelled runs, and runs by platform-team, qa. A template without an estimate shows as No estimate, never as zero hours.',
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        'Runs by people outside the excluded groups, on days a collection covered.',
      ),
    ).toBeInTheDocument();
  });

  it.each<{
    label: string;
    pillar: MeasureCategory;
    measure: MeasureDefinition;
    rules: ValueOverview['rules'];
    text: string;
    absent: (string | RegExp)[];
  }>([
    {
      label: 'drops the group list when no group is excluded',
      pillar: 'time-saved',
      measure: timeSaved,
      rules: { excludedGroups: [], excludedUsers: [] },
      text: 'Failed or cancelled runs. A template without an estimate shows as No estimate, never as zero hours.',
      absent: [/runs by/],
    },
    {
      label: 'names the excluded users when only users are excluded',
      pillar: 'time-saved',
      measure: timeSaved,
      rules: {
        excludedGroups: [],
        excludedUsers: ['user:default/alice', 'user:default/bob'],
      },
      text: 'Failed or cancelled runs, and runs by user:default/alice, user:default/bob. A template without an estimate shows as No estimate, never as zero hours.',
      absent: [
        'Failed or cancelled runs. A template without an estimate shows as No estimate, never as zero hours.',
      ],
    },
    {
      label: 'lists the excluded groups, then the excluded users',
      pillar: 'queue-avoided',
      measure: templateRuns,
      rules: {
        excludedGroups: ['group:default/platform-admins'],
        excludedUsers: ['user:default/alice'],
      },
      text: 'Failed or cancelled runs, and runs by group:default/platform-admins, user:default/alice.',
      absent: [],
    },
  ])(
    'words the left-out rule: $label',
    async ({ pillar, measure, rules, text, absent }) => {
      await renderHow(
        overviewWith([connectedPillar(pillar, measure)], rules),
        pillar,
      );

      expect(screen.getByText(text)).toBeInTheDocument();
      for (const absentText of absent) {
        expect(screen.queryByText(absentText)).not.toBeInTheDocument();
      }
    },
  );

  it('gives the queue headline its rules and each supporting measure its one-line description', async () => {
    await renderHow(
      overviewWith([
        connectedPillar('queue-avoided', templateRuns, [runDuration]),
      ]),
      'queue-avoided',
    );

    expect(
      screen.getByText(
        'Failed or cancelled runs, and runs by platform-team, qa.',
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('heading', { name: 'Median time to ready' }),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        'Median minutes from starting a run to its completion, over the runs that count.',
      ),
    ).toBeInTheDocument();
    expect(screen.getAllByText('Measured')).toHaveLength(2);
  });

  it('shows a configured measure its own title, description, and source line', async () => {
    await renderHow(
      overviewWith([connectedPillar('loss-avoided', incidentLoss)]),
      'loss-avoided',
    );

    expect(
      screen.getByRole('heading', { name: 'Incident loss' }),
    ).toBeInTheDocument();
    expect(
      screen.getByText('Loss avoided by faster rollbacks.'),
    ).toBeInTheDocument();
    expect(
      screen.getByText('Prometheus, combined per period by sum.'),
    ).toBeInTheDocument();
    expect(screen.queryByText('What counts')).not.toBeInTheDocument();
  });

  it('says why a pillar with no measure is not connected', async () => {
    await renderHow(overviewWith([]), 'loss-avoided');

    expect(
      screen.getByText(
        'No source measures this pillar yet. An administrator connects one by adding a Prometheus or Loki measure with category loss-avoided to platformValue.measures.',
      ),
    ).toBeInTheDocument();
    expect(screen.queryByText('What counts')).not.toBeInTheDocument();
  });

  it('names only the unconfigured source when a configured measure shares the pillar', async () => {
    const lossFromLoki: MeasureDefinition = {
      ...incidentLoss,
      id: 'loki-loss',
      title: 'Loki loss',
      description: undefined,
      source: 'loki',
    };
    const pillar: PillarView = {
      pillar: 'loss-avoided',
      state: 'not-connected',
      reason: 'source-not-configured',
      measures: [
        {
          measure: incidentLoss,
          period: evaluation({ status: 'ok', value: 42 }),
        },
        {
          measure: lossFromLoki,
          period: evaluation({
            status: 'no-data',
            reason: 'source-not-configured',
          }),
        },
      ],
    };
    await renderHow(overviewWith([pillar]), 'loss-avoided');

    expect(
      screen.getByText(
        'The measures of this pillar read Loki, which is not configured.',
      ),
    ).toBeInTheDocument();
    expect(screen.queryByText(/read Prometheus/)).not.toBeInTheDocument();
  });
});
