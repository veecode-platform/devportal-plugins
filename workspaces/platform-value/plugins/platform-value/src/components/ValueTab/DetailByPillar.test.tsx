import { screen, within } from '@testing-library/react';
import { translationApiRef } from '@backstage/core-plugin-api/alpha';
import {
  mockApis,
  renderInTestApp,
  TestApiProvider,
} from '@backstage/test-utils';
import type {
  BuiltinMeasureDefinition,
  CollectionReport,
  Comparison,
  ConfiguredMeasureDefinition,
  Evaluation,
  HeadlineResult,
  MeasureDefinition,
  MeasureReading,
  MeasureResult,
  PillarView,
  TemplateRow,
  ValueOverview,
} from '@veecode-platform/backstage-plugin-platform-value-common';
import { DetailByPillar } from './DetailByPillar';
import { queueAvoidedPillar, templateRows, timeSavedPillar } from './fixtures';

const PERIOD = { from: '2026-11-18', to: '2026-12-15' };

const UNAVAILABLE: Comparison = {
  status: 'unavailable',
  reason: 'no-value',
  current: PERIOD,
  previous: PERIOD,
};

const TIME_SAVED: BuiltinMeasureDefinition = {
  origin: 'builtin',
  id: 'time-saved',
  source: 'scaffolder',
  category: 'time-saved',
  kind: 'estimated',
  unit: 'hours',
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
  category: 'queue-avoided',
  kind: 'measured',
  unit: 'people',
  aggregation: 'distinct',
};

const INCIDENT_LOSS: ConfiguredMeasureDefinition = {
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

const ROLLBACKS_AVOIDED: ConfiguredMeasureDefinition = {
  origin: 'configured',
  id: 'rollbacks-avoided',
  title: 'Rollbacks avoided',
  source: 'loki',
  category: 'loss-avoided',
  kind: 'measured',
  unit: 'count',
  aggregation: 'sum',
};

function result(
  measure: MeasureDefinition,
  reading: MeasureReading,
): MeasureResult {
  const period: Evaluation = { reading, collectedDays: 28, days: 28 };
  return { measure, period };
}

function headline(
  measure: MeasureDefinition,
  reading: MeasureReading,
): HeadlineResult {
  return { ...result(measure, reading), comparison: UNAVAILABLE, buckets: [] };
}

const TEMPLATES: TemplateRow[] = [
  {
    templateRef: 'template:default/create-service',
    title: 'Create a service',
    estimateHours: 45,
    estimateSource: 'Platform team estimate',
    values: {
      'time-saved': { status: 'ok', value: 180 },
      'template-runs': { status: 'ok', value: 5 },
      'runs-without-estimate': { status: 'ok', value: 1, outOf: 5 },
      'run-duration': { status: 'ok', value: 12.5 },
      'template-users': { status: 'ok', value: 3 },
    },
  },
  {
    templateRef: 'template:default/create-database',
    title: 'Create a database',
    estimateHours: 10,
    estimateSource: 'Data team estimate',
    values: {
      'time-saved': { status: 'ok', value: 80 },
      'template-runs': { status: 'ok', value: 8 },
      'runs-without-estimate': { status: 'ok', value: 0, outOf: 8 },
      'run-duration': { status: 'ok', value: 6 },
      'template-users': { status: 'ok', value: 2 },
    },
  },
  {
    templateRef: 'template:default/create-bucket',
    title: 'Create a bucket',
    values: {
      'time-saved': { status: 'no-data', reason: 'no-estimate' },
      'template-runs': { status: 'ok', value: 3 },
      'runs-without-estimate': { status: 'ok', value: 3, outOf: 3 },
      'run-duration': { status: 'ok', value: 3.2 },
      'template-users': { status: 'ok', value: 1 },
    },
  },
];

const COLLECTION: CollectionReport = {
  state: 'up-to-date',
  configuredSources: 2,
  totalSources: 3,
  sources: [],
};

function overview(overrides: Partial<ValueOverview> = {}): ValueOverview {
  const pillars: PillarView[] = [
    {
      pillar: 'time-saved',
      state: 'connected',
      headline: headline(TIME_SAVED, { status: 'ok', value: 260 }),
      supporting: [],
      more: [],
    },
    {
      pillar: 'queue-avoided',
      state: 'connected',
      headline: headline(TEMPLATE_RUNS, { status: 'ok', value: 16 }),
      supporting: [result(RUN_DURATION, { status: 'ok', value: 7.5 })],
      more: [result(TEMPLATE_USERS, { status: 'ok', value: 6 })],
    },
    {
      pillar: 'loss-avoided',
      state: 'connected',
      headline: headline(INCIDENT_LOSS, { status: 'ok', value: 120.25 }),
      supporting: [result(ROLLBACKS_AVOIDED, { status: 'ok', value: 3 })],
      more: [],
    },
    {
      pillar: 'adoption',
      state: 'not-connected',
      reason: 'no-measure',
      measures: [],
    },
  ];
  return {
    period: PERIOD,
    today: '2026-12-15',
    timeZone: 'UTC',
    granularity: 'week',
    pillars,
    templates: TEMPLATES,
    rules: { excludedGroups: [], excludedUsers: [] },
    collection: COLLECTION,
    ...overrides,
  };
}

async function renderDetail(value: ValueOverview = overview()) {
  await renderInTestApp(
    <TestApiProvider apis={[[translationApiRef, mockApis.translation()]]}>
      <DetailByPillar overview={value} />
    </TestApiProvider>,
  );
}

function cellTexts(row: HTMLElement): string[] {
  return within(row)
    .getAllByRole('cell')
    .map(cell => cell.textContent ?? '');
}

function lastCellText(row: HTMLElement): string {
  const texts = cellTexts(row);
  return texts[texts.length - 1];
}

function sumOfReadings(
  rows: TemplateRow[],
  id: 'time-saved' | 'template-runs',
): number {
  return rows.reduce((total, row) => {
    const reading = row.values[id];
    return reading.status === 'ok' ? total + reading.value : total;
  }, 0);
}

function cardValue(pillar: PillarView): number {
  if (pillar.state !== 'connected') {
    throw new Error(`${pillar.pillar} is not connected`);
  }
  const { reading } = pillar.headline.period;
  if (reading.status !== 'ok') {
    throw new Error(`${pillar.pillar} has no value`);
  }
  return reading.value;
}

describe('DetailByPillar', () => {
  it('lists the time saved rows with a total', async () => {
    await renderDetail();

    const table = screen.getByRole('table', { name: 'Time saved' });
    const rows = within(table).getAllByRole('row');
    const bodyRows = rows.slice(1, -1);
    const totalRow = rows[rows.length - 1];

    const rowHours = bodyRows.map(lastCellText);
    expect(rowHours).toEqual(['180 h', '80 h', 'No estimate']);
    expect(lastCellText(totalRow)).toBe('260 h');
  });

  it('shows No estimate for a template without an estimate, never 0 h', async () => {
    await renderDetail();

    const table = screen.getByRole('table', { name: 'Time saved' });
    const row = within(table).getByRole('row', { name: /create a bucket/i });

    expect(lastCellText(row)).toBe('No estimate');
    expect(within(row).queryByText('0 h')).not.toBeInTheDocument();
  });

  it('says in the language of the page that an estimate was filled later', async () => {
    const [service] = TEMPLATES;
    await renderDetail(
      overview({
        templates: [
          {
            ...service,
            estimateSource:
              'Platform team (preenchida depois, pela estimativa atual do template)',
          },
        ],
      }),
    );

    const table = screen.getByRole('table', { name: 'Time saved' });
    const row = within(table).getByRole('row', { name: /create a service/i });
    expect(cellTexts(row)[2]).toBe(
      "Platform team (filled in later, from the template's current estimate)",
    );
  });

  it('shows the queue total as the card runs and the pillar median, not a sum of medians', async () => {
    await renderDetail();

    const table = screen.getByRole('table', { name: 'Queue avoided' });
    const rows = within(table).getAllByRole('row');

    expect(rows.slice(1, -1).map(cellTexts)).toEqual([
      ['Create a database', '8', '6 min'],
      ['Create a service', '5', '12.5 min'],
      ['Create a bucket', '3', '3.2 min'],
    ]);
    expect(cellTexts(rows[rows.length - 1])).toEqual([
      'Total',
      '16',
      '7.5 min',
    ]);
  });

  it('shows Source not connected for a pillar without a source', async () => {
    await renderDetail();

    expect(screen.getByText('Source not connected')).toBeInTheDocument();
    expect(
      screen.getByText(/no source measures this pillar yet/i),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('table', { name: 'Adoption' }),
    ).not.toBeInTheDocument();
  });

  it('lists the measures of a connected pillar with a configured headline', async () => {
    await renderDetail();

    const table = screen.getByRole('table', { name: 'Loss avoided' });
    const rows = within(table).getAllByRole('row');

    expect(rows.slice(1).map(cellTexts)).toEqual([
      ['Incident loss', 'US$ 120.25', 'Measured', 'Prometheus'],
      ['Rollbacks avoided', '3', 'Measured', 'Loki'],
    ]);
  });

  it('lists the other measures of a built-in pillar under its template table', async () => {
    await renderDetail();

    const table = screen.getByRole('table', {
      name: 'Queue avoided: other measures',
    });
    const rows = within(table).getAllByRole('row');

    expect(rows.slice(1).map(cellTexts)).toEqual([
      ['People', '6 people', 'Measured', 'Template runs'],
    ]);
  });

  it('does not repeat the queue median among the other measures', async () => {
    const base = overview();
    const pillars = base.pillars.map(pillar =>
      pillar.pillar === 'queue-avoided' && pillar.state === 'connected'
        ? {
            ...pillar,
            supporting: [],
            more: [...pillar.supporting, ...pillar.more],
          }
        : pillar,
    );
    await renderDetail({ ...base, pillars });

    const table = screen.getByRole('table', {
      name: 'Queue avoided: other measures',
    });
    const rows = within(table).getAllByRole('row');

    expect(rows.slice(1).map(cellTexts)).toEqual([
      ['People', '6 people', 'Measured', 'Template runs'],
    ]);
  });

  it('says the templates are empty instead of drawing the template tables', async () => {
    await renderDetail(overview({ templates: [] }));

    expect(
      screen.getAllByText('No template run counts in this period.'),
    ).toHaveLength(2);
    expect(
      screen.queryByRole('table', { name: 'Time saved' }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole('table', { name: 'Queue avoided' }),
    ).not.toBeInTheDocument();
  });

  it('the template rows add up to the card values', () => {
    const rows = templateRows();

    expect(sumOfReadings(rows, 'time-saved')).toBe(
      cardValue(timeSavedPillar()),
    );
    expect(sumOfReadings(rows, 'template-runs')).toBe(
      cardValue(queueAvoidedPillar()),
    );
  });
});
