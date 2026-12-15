import type {
  DailyPoint,
  MeasureReading,
  MeasureSeries,
  MeasureSummary,
  TimeSavedDetail,
  ValueSummary,
} from '@veecode-platform/backstage-plugin-platform-value-common';

const period = { from: '2026-11-18', to: '2026-12-15' };

function measure(
  overrides: Pick<MeasureSummary, 'id' | 'title' | 'category'> &
    Partial<MeasureSummary>,
): MeasureSummary {
  return {
    kind: 'measured',
    unit: 'count',
    source: 'scaffolder',
    aggregation: 'sum',
    reading: { status: 'ok', value: 0 },
    daysWithData: 28,
    daysInPeriod: 28,
    ...overrides,
  };
}

export function valueSummary(
  lossAvoided: MeasureReading = { status: 'ok', value: 141.61 },
): ValueSummary {
  const measures: MeasureSummary[] = [
    measure({
      id: 'time-saved',
      title: 'Time saved',
      description: 'Estimated hours saved by completed template runs.',
      category: 'time-saved',
      kind: 'estimated',
      unit: 'hours',
      reading: { status: 'ok', value: 270 },
    }),
    measure({
      id: 'template-runs',
      title: 'Template runs',
      category: 'queue-avoided',
      reading: { status: 'ok', value: 19 },
      daysWithData: 26,
    }),
    measure({
      id: 'run-duration',
      title: 'Run duration',
      category: 'queue-avoided',
      unit: 'minutes',
      aggregation: 'avg',
      reading: { status: 'ok', value: 1.7 },
    }),
    measure({
      id: 'incident-loss',
      title: 'Incident loss',
      description: 'Loss avoided by faster rollbacks.',
      category: 'loss-avoided',
      kind: 'measured',
      unit: 'usd',
      source: 'prometheus',
      reading: lossAvoided,
    }),
    measure({
      id: 'adoption-rate',
      title: 'Adoption rate',
      category: 'adoption',
      unit: 'percent',
      source: 'loki',
      reading: { status: 'ok', value: 99.8 },
    }),
  ];

  return {
    period,
    timeZone: 'UTC',
    measures,
    headlines: {
      'time-saved': 'time-saved',
      'queue-avoided': 'template-runs',
      'loss-avoided': 'incident-loss',
      adoption: 'adoption-rate',
    },
    sources: [
      {
        id: 'scaffolder',
        configured: true,
        lastSuccessAt: '2026-12-15T09:00:00Z',
        coveredFrom: '2026-11-18',
      },
      {
        id: 'prometheus',
        configured: true,
        lastRunAt: '2026-12-15T09:00:00Z',
        lastError: 'query timed out after 30 seconds',
      },
      { id: 'loki', configured: false },
    ],
  };
}

export function templateRunsSeries(points: DailyPoint[]): MeasureSeries {
  return {
    measure: {
      id: 'template-runs',
      title: 'Template runs',
      category: 'queue-avoided',
      kind: 'measured',
      unit: 'count',
      source: 'scaffolder',
      aggregation: 'sum',
    },
    period,
    points,
  };
}

export function timeSavedDetail(
  total: MeasureReading = { status: 'ok', value: 270 },
): TimeSavedDetail {
  return {
    period,
    total,
    excludedGroups: ['group:default/platform-admins'],
    templates: [
      {
        templateRef: 'template:default/create-service',
        title: 'Create a service',
        estimateHours: 45,
        estimateSource: 'Platform team estimate',
        runs: 8,
        countedRuns: 6,
        hours: 270,
      },
    ],
    runs: [
      {
        taskId: 'task-1',
        templateRef: 'template:default/create-service',
        templateTitle: 'Create a service',
        createdBy: 'user:default/jane',
        status: 'completed',
        createdAt: '2026-12-14T10:00:00Z',
        completedAt: '2026-12-14T10:12:30Z',
        durationMinutes: 12.5,
        counting: { counted: true, estimateHours: 45 },
      },
      {
        taskId: 'task-2',
        templateRef: 'template:default/create-service',
        templateTitle: 'Create a service',
        createdBy: 'user:default/sam',
        status: 'failed',
        createdAt: '2026-12-14T11:00:00Z',
        counting: { counted: false, reason: 'not-completed' },
      },
    ],
  };
}
