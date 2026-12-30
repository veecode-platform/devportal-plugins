import type {
  Bucket,
  BuiltinMeasureDefinition,
  CollectionReport,
  Comparison,
  ConfiguredMeasureDefinition,
  Evaluation,
  HeadlineResult,
  MeasureDefinition,
  MeasureReading,
  MeasureResult,
  NoDataReason,
  PillarView,
  SourceStatus,
  TemplateRow,
  ValueOverview,
} from '@veecode-platform/backstage-plugin-platform-value-common';

const PERIOD = { from: '2026-11-18', to: '2026-12-15' };
const CURRENT_WINDOW = { from: '2026-11-18', to: '2026-12-14' };
const PREVIOUS_WINDOW = { from: '2026-10-22', to: '2026-11-17' };
const PERIOD_DAYS = 28;
const PERIOD_COLLECTED_DAYS = 21;
const CHECKED_AT = '2026-12-15T06:02:00.000Z';

const timeSaved: BuiltinMeasureDefinition = {
  origin: 'builtin',
  id: 'time-saved',
  category: 'time-saved',
  kind: 'estimated',
  unit: 'hours',
  aggregation: 'sum',
  source: 'scaffolder',
};

const runsWithoutEstimate: BuiltinMeasureDefinition = {
  origin: 'builtin',
  id: 'runs-without-estimate',
  category: 'time-saved',
  kind: 'measured',
  unit: 'count',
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

const runDuration: BuiltinMeasureDefinition = {
  origin: 'builtin',
  id: 'run-duration',
  category: 'queue-avoided',
  kind: 'measured',
  unit: 'minutes',
  aggregation: 'median',
  source: 'scaffolder',
};

const templateUsers: BuiltinMeasureDefinition = {
  origin: 'builtin',
  id: 'template-users',
  category: 'queue-avoided',
  kind: 'measured',
  unit: 'people',
  aggregation: 'distinct',
  source: 'scaffolder',
};

const idleSpend: ConfiguredMeasureDefinition = {
  origin: 'configured',
  id: 'idle-spend',
  title: 'Idle spend avoided',
  description: 'Dollars of idle capacity the platform shut down.',
  category: 'loss-avoided',
  kind: 'measured',
  unit: 'usd',
  aggregation: 'sum',
  source: 'prometheus',
};

const NOT_COLLECTED = 'not-collected';
type WeekValue = number | typeof NOT_COLLECTED;

interface Week {
  from: string;
  to: string;
  days: number;
  clipped?: boolean;
  inProgress?: boolean;
}

const WEEKS: readonly Week[] = [
  { from: '2026-11-18', to: '2026-11-22', days: 5, clipped: true },
  { from: '2026-11-23', to: '2026-11-29', days: 7 },
  { from: '2026-11-30', to: '2026-12-06', days: 7 },
  { from: '2026-12-07', to: '2026-12-13', days: 7 },
  {
    from: '2026-12-14',
    to: '2026-12-15',
    days: 2,
    clipped: true,
    inProgress: true,
  },
];

function ok(value: number, outOf?: number): MeasureReading {
  return outOf === undefined
    ? { status: 'ok', value }
    : { status: 'ok', value, outOf };
}

function noData(reason: NoDataReason): MeasureReading {
  return { status: 'no-data', reason };
}

function periodEvaluation(reading: MeasureReading): Evaluation {
  return {
    reading,
    collectedDays: PERIOD_COLLECTED_DAYS,
    days: PERIOD_DAYS,
  };
}

function weeklyBuckets(values: readonly WeekValue[]): Bucket[] {
  return WEEKS.map((week, index): Bucket => {
    const value = values[index];
    if (value === undefined) {
      throw new Error(`no value for week ${index + 1}`);
    }
    const common = {
      from: week.from,
      to: week.to,
      days: week.days,
      clipped: week.clipped ?? false,
      inProgress: week.inProgress ?? false,
    };
    if (value === NOT_COLLECTED) {
      return {
        ...common,
        collectedDays: 0,
        reading: noData('not-collected'),
        state: 'not-collected',
      };
    }
    return {
      ...common,
      collectedDays: week.days,
      reading: ok(value),
      state: week.clipped ? 'partial' : 'complete',
    };
  });
}

function comparedWith(current: number, previous: number): Comparison {
  return {
    status: 'ok',
    current: CURRENT_WINDOW,
    previous: PREVIOUS_WINDOW,
    currentValue: current,
    previousValue: previous,
    delta: current - previous,
    ratio: (current - previous) / previous,
  };
}

const COMPARISON_UNAVAILABLE: Comparison = {
  status: 'unavailable',
  reason: 'previous-incomplete',
  current: CURRENT_WINDOW,
  previous: PREVIOUS_WINDOW,
};

function headline(
  measure: MeasureDefinition,
  reading: MeasureReading,
  buckets: Bucket[],
  comparison: Comparison,
): HeadlineResult {
  return { measure, period: periodEvaluation(reading), comparison, buckets };
}

function measureResult(
  measure: MeasureDefinition,
  reading: MeasureReading,
): MeasureResult {
  return { measure, period: periodEvaluation(reading) };
}

export function timeSavedPillar(): PillarView {
  return {
    pillar: 'time-saved',
    state: 'connected',
    headline: headline(
      timeSaved,
      ok(270),
      weeklyBuckets([30, 60, NOT_COLLECTED, 150, 30]),
      comparedWith(270, 197),
    ),
    supporting: [measureResult(runsWithoutEstimate, ok(2, 19))],
    more: [],
  };
}

export function queueAvoidedPillar(): PillarView {
  return {
    pillar: 'queue-avoided',
    state: 'connected',
    headline: headline(
      templateRuns,
      ok(19),
      weeklyBuckets([2, 4, NOT_COLLECTED, 9, 4]),
      comparedWith(19, 12),
    ),
    supporting: [
      measureResult(runDuration, ok(14)),
      measureResult(templateUsers, ok(7)),
    ],
    more: [],
  };
}

export function lossAvoidedPillar(): PillarView {
  return {
    pillar: 'loss-avoided',
    state: 'connected',
    headline: headline(
      idleSpend,
      ok(120.25),
      weeklyBuckets([18.25, 36.5, NOT_COLLECTED, 45, 20.5]),
      COMPARISON_UNAVAILABLE,
    ),
    supporting: [],
    more: [],
  };
}

export function adoptionPillar(): PillarView {
  return {
    pillar: 'adoption',
    state: 'not-connected',
    reason: 'no-measure',
    measures: [],
  };
}

export function defaultPillars(): PillarView[] {
  return [
    timeSavedPillar(),
    queueAvoidedPillar(),
    lossAvoidedPillar(),
    adoptionPillar(),
  ];
}

export function templateRows(): TemplateRow[] {
  return [
    {
      templateRef: 'template:default/sandbox-environment',
      title: 'Sandbox environment',
      estimateHours: 12,
      estimateSource: 'Platform team',
      values: {
        'time-saved': ok(180),
        'template-runs': ok(15),
        'run-duration': ok(13),
        'runs-without-estimate': ok(0, 15),
        'template-users': ok(5),
      },
    },
    {
      templateRef: 'template:default/api-docs',
      title: 'API documentation',
      estimateHours: 45,
      estimateSource: 'API guild',
      values: {
        'time-saved': ok(90),
        'template-runs': ok(2),
        'run-duration': ok(16),
        'runs-without-estimate': ok(0, 2),
        'template-users': ok(2),
      },
    },
    {
      templateRef: 'template:default/service-catalog-entry',
      title: 'Service catalog entry',
      values: {
        'time-saved': noData('no-estimate'),
        'template-runs': ok(2),
        'run-duration': ok(22),
        'runs-without-estimate': ok(2, 2),
        'template-users': ok(2),
      },
    },
  ];
}

export function collectionReport(): CollectionReport {
  const sources: SourceStatus[] = [
    {
      id: 'scaffolder',
      state: 'up-to-date',
      lastRunAt: CHECKED_AT,
      lastSuccessAt: CHECKED_AT,
      coveredFrom: PERIOD.from,
      measureIds: [
        'time-saved',
        'template-runs',
        'run-duration',
        'runs-without-estimate',
        'template-users',
      ],
    },
    {
      id: 'prometheus',
      state: 'up-to-date',
      lastRunAt: CHECKED_AT,
      lastSuccessAt: CHECKED_AT,
      coveredFrom: PERIOD.from,
      measureIds: ['idle-spend'],
    },
    { id: 'loki', state: 'not-configured', measureIds: [] },
  ];
  return {
    state: 'up-to-date',
    configuredSources: 2,
    totalSources: 3,
    lastSuccessAt: CHECKED_AT,
    sources,
  };
}

export function valueOverview(
  overrides: Partial<ValueOverview> = {},
): ValueOverview {
  return {
    period: { ...PERIOD },
    today: '2026-12-15',
    timeZone: 'America/Sao_Paulo',
    granularity: 'week',
    pillars: defaultPillars(),
    templates: templateRows(),
    rules: {
      excludedGroups: ['group:default/platform-team'],
      excludedUsers: [],
    },
    collection: collectionReport(),
    ...overrides,
  };
}
