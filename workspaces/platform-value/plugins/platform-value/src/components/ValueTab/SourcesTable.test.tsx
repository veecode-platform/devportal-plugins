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
  MeasureDefinition,
  MeasureResult,
  PillarView,
  SourceState,
  SourceStatus,
  ValueOverview,
} from '@veecode-platform/backstage-plugin-platform-value-common';
import { SourcesTable } from './SourcesTable';

const PERIOD = { from: '2026-11-18', to: '2026-12-15' };

const NO_COMPARISON: Comparison = {
  status: 'unavailable',
  reason: 'no-value',
  current: PERIOD,
  previous: PERIOD,
};

const TIME_SAVED: BuiltinMeasureDefinition = {
  origin: 'builtin',
  id: 'time-saved',
  category: 'time-saved',
  kind: 'estimated',
  unit: 'hours',
  aggregation: 'sum',
  source: 'scaffolder',
};

const TEMPLATE_RUNS: BuiltinMeasureDefinition = {
  origin: 'builtin',
  id: 'template-runs',
  category: 'queue-avoided',
  kind: 'measured',
  unit: 'count',
  aggregation: 'sum',
  source: 'scaffolder',
};

const CLOUD_SPEND: ConfiguredMeasureDefinition = {
  origin: 'configured',
  id: 'cloud-spend',
  category: 'loss-avoided',
  kind: 'measured',
  unit: 'usd',
  aggregation: 'sum',
  source: 'prometheus',
  title: 'Cloud spend avoided',
  description: 'Spend the platform prevented, as the cost exporter counts it.',
};

function result(measure: MeasureDefinition): MeasureResult {
  return {
    measure,
    period: {
      reading: { status: 'ok', value: 12 },
      collectedDays: 28,
      days: 28,
    },
  };
}

const PILLARS: PillarView[] = [
  {
    pillar: 'time-saved',
    state: 'connected',
    headline: {
      ...result(TIME_SAVED),
      comparison: NO_COMPARISON,
      buckets: [],
    },
    supporting: [],
    more: [],
  },
  {
    pillar: 'queue-avoided',
    state: 'connected',
    headline: {
      ...result(TEMPLATE_RUNS),
      comparison: NO_COMPARISON,
      buckets: [],
    },
    supporting: [],
    more: [],
  },
  {
    pillar: 'loss-avoided',
    state: 'connected',
    headline: {
      ...result(CLOUD_SPEND),
      comparison: NO_COMPARISON,
      buckets: [],
    },
    supporting: [],
    more: [],
  },
  {
    pillar: 'adoption',
    state: 'not-connected',
    reason: 'no-measure',
    measures: [],
  },
];

const SCAFFOLDER: SourceStatus = {
  id: 'scaffolder',
  state: 'up-to-date',
  lastRunAt: '2026-12-15T12:00:00Z',
  lastSuccessAt: '2026-12-15T12:00:00Z',
  coveredFrom: '2026-11-18',
  measureIds: ['time-saved', 'template-runs'],
};

const PROMETHEUS_FAILING: SourceStatus = {
  id: 'prometheus',
  state: 'failing',
  lastRunAt: '2026-12-15T12:00:00Z',
  lastSuccessAt: '2026-12-14T12:00:00Z',
  lastError: 'query timed out after 30s',
  coveredFrom: '2026-11-18',
  measureIds: ['cloud-spend'],
};

const LOKI_NEVER: SourceStatus = {
  id: 'loki',
  state: 'never-collected',
  measureIds: [],
};

function overviewWith(sources: SourceStatus[]): ValueOverview {
  const collection: CollectionReport = {
    state: 'failing',
    configuredSources: 2,
    totalSources: 3,
    lastSuccessAt: '2026-12-15T12:00:00Z',
    sources,
  };
  return {
    period: PERIOD,
    today: '2026-12-15',
    timeZone: 'UTC',
    granularity: 'week',
    pillars: PILLARS,
    templates: [],
    rules: { excludedGroups: [], excludedUsers: [] },
    collection,
  };
}

async function renderSources(sources: SourceStatus[]) {
  await renderInTestApp(
    <TestApiProvider apis={[[translationApiRef, mockApis.translation()]]}>
      <SourcesTable overview={overviewWith(sources)} />
    </TestApiProvider>,
  );
}

function rowFor(sourceName: string): HTMLElement {
  const row = screen.getByText(sourceName).closest('tr');
  if (!row) {
    throw new Error(`no table row names the source ${sourceName}`);
  }
  return row;
}

describe('SourcesTable', () => {
  it('titles the table and labels its columns', async () => {
    await renderSources([SCAFFOLDER]);

    expect(
      screen.getByRole('heading', { name: 'Sources' }),
    ).toBeInTheDocument();
    const headers = screen
      .getAllByRole('columnheader')
      .map(header => header.textContent);
    expect(headers).toEqual([
      'Source',
      'State',
      'Last success',
      'Covered from',
      'Measures',
    ]);
  });

  it('shows one row per source in the order the report gives, named as the page names it', async () => {
    await renderSources([SCAFFOLDER, PROMETHEUS_FAILING, LOKI_NEVER]);

    const rows = screen.getAllByRole('row').slice(1);
    expect(
      rows.map(row => within(row).getAllByRole('cell')[0].textContent),
    ).toEqual(['Template runs', 'Prometheus', 'Loki']);
  });

  it.each<[SourceState, string]>([
    ['up-to-date', 'Up to date'],
    ['stale', 'Late'],
    ['failing', 'Failing'],
    ['never-collected', 'Never collected'],
    ['not-configured', 'Not configured'],
  ])('shows a source in state %s with the chip "%s"', async (state, label) => {
    await renderSources([{ id: 'prometheus', state, measureIds: [] }]);

    expect(within(rowFor('Prometheus')).getByText(label)).toBeInTheDocument();
  });

  it('shows the error of a failing source under its state chip', async () => {
    await renderSources([PROMETHEUS_FAILING]);

    const stateCell = within(rowFor('Prometheus')).getAllByRole('cell')[1];
    expect(within(stateCell).getByText('Failing')).toBeInTheDocument();
    expect(
      within(stateCell).getByText('query timed out after 30s'),
    ).toBeInTheDocument();
  });

  it('names the measures that read a source by their built-in title or configured title', async () => {
    await renderSources([SCAFFOLDER, PROMETHEUS_FAILING]);

    const scaffolderMeasures = within(rowFor('Template runs')).getAllByRole(
      'cell',
    )[4];
    expect(
      within(scaffolderMeasures).getByText('Time saved'),
    ).toBeInTheDocument();
    expect(within(scaffolderMeasures).getByText('Runs')).toBeInTheDocument();
    expect(
      within(scaffolderMeasures).queryByText('time-saved'),
    ).not.toBeInTheDocument();

    expect(
      within(rowFor('Prometheus')).getByText('Cloud spend avoided'),
    ).toBeInTheDocument();
  });

  it('shows the last success as a date and time, and the coverage start as a day', async () => {
    await renderSources([SCAFFOLDER]);

    const row = rowFor('Template runs');
    expect(within(row).getByText(/15 Dec 2026/)).toBeInTheDocument();
    expect(within(row).getByText('18 Nov')).toBeInTheDocument();
  });

  it('shows an en dash for each cell a source has no value for', async () => {
    await renderSources([LOKI_NEVER]);

    const row = rowFor('Loki');
    expect(within(row).getByText('Never collected')).toBeInTheDocument();
    expect(within(row).getAllByText('–')).toHaveLength(3);
  });
});
