import { mockServices, TestDatabases } from '@backstage/backend-test-utils';
import { NotFoundError } from '@backstage/errors';
import { PlatformValueConfig } from '../config';
import {
  CollectedRun,
  DailyReading,
  QueryMeasure,
  TemplateRunCollector,
} from '../collectors/types';
import { DatabaseStore } from '../store/DatabaseStore';
import { PlatformValueService } from './PlatformValueService';

const databases = TestDatabases.create({ ids: ['SQLITE_3'] });

const FIRST_DAY = new Date('2026-12-15T12:00:00Z');
const NEXT_DAY = new Date('2026-12-16T12:00:00Z');

const PROMETHEUS_REQUESTS = {
  id: 'requests',
  title: 'Requests',
  category: 'queue-avoided',
  kind: 'measured',
  unit: 'count',
  source: 'prometheus',
  aggregation: 'sum',
  query: 'sum(increase(requests[1d]))',
} as const;

function config(
  overrides: Partial<PlatformValueConfig> = {},
): PlatformValueConfig {
  return {
    timeZone: 'UTC',
    lookbackDays: 7,
    backfillDays: 90,
    schedule: { frequency: { hours: 24 }, timeout: { minutes: 30 } },
    excludedUsers: ['user:default/platform-admin'],
    excludedGroups: ['group:default/platform-team'],
    sources: {},
    measures: [],
    headlines: { 'time-saved': 'time-saved', 'queue-avoided': 'template-runs' },
    ...overrides,
  };
}

function completedRun(overrides: Partial<CollectedRun> = {}): CollectedRun {
  return {
    taskId: 'task-ana',
    day: '2026-12-14',
    templateRef: 'template:default/new-service',
    templateTitle: 'New service',
    createdBy: 'user:default/ana',
    status: 'completed',
    createdAt: '2026-12-14T10:00:00.000Z',
    completedAt: '2026-12-14T10:30:00.000Z',
    durationMinutes: 30,
    counting: { counted: true, estimateHours: 45 },
    estimateSource: 'annotation v1',
    ...overrides,
  };
}

async function createStore(): Promise<DatabaseStore> {
  const client = await databases.init('SQLITE_3');
  return DatabaseStore.create({ database: { getClient: async () => client } });
}

/** A service over a fresh database; the test controls the runs collected and the clock. */
async function harness(
  options: {
    config?: PlatformValueConfig;
    readDays?: (
      measure: QueryMeasure,
      days: string[],
    ) => Promise<DailyReading[]>;
  } = {},
) {
  const store = await createStore();
  let runs: CollectedRun[] = [];
  let clock = FIRST_DAY;
  const runCollector: TemplateRunCollector = {
    collect: async () => runs,
  };
  const readDays =
    options.readDays ??
    (async (_measure: QueryMeasure, days: string[]): Promise<DailyReading[]> =>
      days.map(day => ({ day, reading: { status: 'ok', value: 1 } })));
  const trigger = jest.fn(async () => {});

  const service = new PlatformValueService({
    store,
    config: options.config ?? config(),
    runCollector,
    queryCollector: { readDays },
    logger: mockServices.logger.mock(),
    trigger,
    now: () => clock,
  });

  return {
    service,
    trigger,
    setRuns(next: CollectedRun[]) {
      runs = next;
    },
    setClock(next: Date) {
      clock = next;
    },
  };
}

describe('PlatformValueService', () => {
  it('reports no-data, never zero, before anything was collected', async () => {
    const { service } = await harness({
      config: config({
        sources: { prometheus: { baseUrl: 'https://metrics.example.test' } },
        measures: [PROMETHEUS_REQUESTS],
      }),
    });

    const summary = await service.getSummary(7);
    const byId = Object.fromEntries(summary.measures.map(m => [m.id, m]));

    expect(byId['time-saved']).toMatchObject({
      reading: { status: 'no-data', reason: 'not collected yet' },
      daysWithData: 0,
      daysInPeriod: 7,
    });
    expect(byId['template-runs']?.reading).toEqual({
      status: 'no-data',
      reason: 'not collected yet',
    });
    expect(byId.requests).toMatchObject({
      reading: { status: 'no-data', reason: 'not collected' },
      daysWithData: 0,
    });
    expect(
      summary.sources.map(source => [
        source.id,
        source.configured,
        source.lastSuccessAt,
      ]),
    ).toEqual([
      ['scaffolder', true, undefined],
      ['prometheus', true, undefined],
      ['loki', false, undefined],
    ]);
  });

  it('reads a measure whose source is not configured as no-data for that reason', async () => {
    const { service } = await harness({
      config: config({
        measures: [
          {
            id: 'logins',
            title: 'Logins',
            category: 'adoption',
            kind: 'measured',
            unit: 'people',
            source: 'loki',
            aggregation: 'sum',
            query: '{app="portal"}',
          },
        ],
      }),
    });

    const summary = await service.getSummary(3);

    expect(summary.measures.find(m => m.id === 'logins')?.reading).toEqual({
      status: 'no-data',
      reason: 'source not configured',
    });
  });

  it('counts completed runs outside the excluded users and sums their estimates', async () => {
    const { service, setRuns } = await harness();
    setRuns([
      completedRun(),
      completedRun({
        taskId: 'task-bob',
        createdBy: 'user:default/bob',
        durationMinutes: 60,
        counting: { counted: false, reason: 'no-estimate' },
        estimateSource: undefined,
      }),
      completedRun({
        taskId: 'task-admin',
        createdBy: 'user:default/platform-admin',
        counting: { counted: false, reason: 'excluded-user' },
      }),
      completedRun({
        taskId: 'task-failed',
        status: 'failed',
        durationMinutes: undefined,
        counting: { counted: false, reason: 'not-completed' },
      }),
    ]);
    await service.collect();

    const summary = await service.getSummary(7);
    const byId = Object.fromEntries(summary.measures.map(m => [m.id, m]));

    expect(byId['time-saved']?.reading).toEqual({ status: 'ok', value: 45 });
    expect(byId['template-runs']?.reading).toEqual({ status: 'ok', value: 2 });
    expect(byId['run-duration']?.reading).toEqual({ status: 'ok', value: 45 });
  });

  it('keeps the estimate frozen at the first collection when the collector reads a new one', async () => {
    const { service, setRuns, setClock } = await harness();
    setRuns([completedRun()]);
    await service.collect();

    setClock(NEXT_DAY);
    setRuns([
      completedRun({
        counting: { counted: true, estimateHours: 50 },
        estimateSource: 'annotation v2',
      }),
    ]);
    await service.collect();

    const summary = await service.getSummary(7);
    const detail = await service.getTimeSaved(7);

    expect(summary.measures.find(m => m.id === 'time-saved')?.reading).toEqual({
      status: 'ok',
      value: 45,
    });
    expect(detail.templates).toEqual([
      expect.objectContaining({
        templateRef: 'template:default/new-service',
        estimateHours: 45,
        estimateSource: 'annotation v1',
        hours: 45,
      }),
    ]);
  });

  it('keeps the last success and records the error when a later collection of runs fails', async () => {
    const store = await createStore();
    let calls = 0;
    const runCollector: TemplateRunCollector = {
      collect: async () => {
        calls += 1;
        if (calls === 1) {
          return [completedRun()];
        }
        throw new Error('catalog unreachable');
      },
    };
    const service = new PlatformValueService({
      store,
      config: config(),
      runCollector,
      queryCollector: { readDays: async () => [] },
      logger: mockServices.logger.mock(),
      trigger: async () => {},
      now: () => FIRST_DAY,
    });

    await service.collect();
    await expect(service.collect()).resolves.toBeUndefined();

    const summary = await service.getSummary(7);
    expect(summary.sources.find(source => source.id === 'scaffolder')).toEqual({
      id: 'scaffolder',
      configured: true,
      lastRunAt: FIRST_DAY.toISOString(),
      lastSuccessAt: FIRST_DAY.toISOString(),
      lastError: 'catalog unreachable',
    });
    expect(summary.measures.find(m => m.id === 'time-saved')?.reading).toEqual({
      status: 'ok',
      value: 45,
    });
  });

  it('sums the days with data, skips days without data, and keeps the readings of a failed source', async () => {
    let failNext = false;
    const { service } = await harness({
      config: config({
        sources: { prometheus: { baseUrl: 'https://metrics.example.test' } },
        measures: [PROMETHEUS_REQUESTS],
      }),
      readDays: async (_measure, days) => {
        if (failNext) {
          throw new Error('timeout after 30s');
        }
        return days.map((day, index) =>
          index === days.length - 1
            ? { day, reading: { status: 'no-data', reason: 'series is empty' } }
            : { day, reading: { status: 'ok', value: 1 } },
        );
      },
    });

    await service.collect();
    expect(
      (await service.getSummary(7)).measures.find(m => m.id === 'requests'),
    ).toMatchObject({
      reading: { status: 'ok', value: 6 },
      daysWithData: 6,
      daysInPeriod: 7,
    });

    failNext = true;
    await service.collect();

    const summary = await service.getSummary(7);
    expect(summary.measures.find(m => m.id === 'requests')?.reading).toEqual({
      status: 'ok',
      value: 6,
    });
    expect(
      summary.sources.find(source => source.id === 'prometheus'),
    ).toMatchObject({
      configured: true,
      lastError: 'timeout after 30s',
      lastSuccessAt: FIRST_DAY.toISOString(),
    });
  });

  it('reports the period median as no-data when no completed run has a duration', async () => {
    const { service, setRuns } = await harness();
    setRuns([
      completedRun({
        status: 'processing',
        durationMinutes: undefined,
        counting: { counted: false, reason: 'not-completed' },
      }),
    ]);
    await service.collect();

    const summary = await service.getSummary(7);

    expect(
      summary.measures.find(m => m.id === 'run-duration')?.reading,
    ).toEqual({
      status: 'no-data',
      reason: 'no completed runs in the period',
    });
  });

  it('builds a daily series for a built-in measure and rejects an unknown id', async () => {
    const { service, setRuns } = await harness();
    setRuns([completedRun()]);
    await service.collect();

    const series = await service.getSeries('time-saved', 3);

    expect(series.points).toEqual([
      { day: '2026-12-13', reading: { status: 'ok', value: 0 } },
      { day: '2026-12-14', reading: { status: 'ok', value: 45 } },
      { day: '2026-12-15', reading: { status: 'ok', value: 0 } },
    ]);
    expect(series.measure).toMatchObject({ id: 'time-saved', unit: 'hours' });

    await expect(service.getSeries('does-not-exist', 3)).rejects.toThrow(
      NotFoundError,
    );
  });

  it('lists the runs of the period newest first, with each template aggregated', async () => {
    const { service, setRuns } = await harness();
    setRuns([
      completedRun({
        taskId: 'older',
        day: '2026-12-13',
        createdAt: '2026-12-13T09:00:00.000Z',
        templateTitle: 'Old title',
        counting: { counted: true, estimateHours: 40 },
        estimateSource: 'annotation v0',
      }),
      completedRun({ taskId: 'newer', createdAt: '2026-12-14T09:00:00.000Z' }),
      completedRun({
        taskId: 'small',
        templateRef: 'template:default/small',
        templateTitle: 'Small',
        createdAt: '2026-12-14T11:00:00.000Z',
        counting: { counted: true, estimateHours: 10 },
      }),
    ]);
    await service.collect();

    const detail = await service.getTimeSaved(7);

    expect(detail.excludedGroups).toEqual(['group:default/platform-team']);
    expect(detail.totalHours).toBe(95);
    expect(detail.runs.map(run => run.taskId)).toEqual([
      'small',
      'newer',
      'older',
    ]);
    expect(detail.templates).toEqual([
      {
        templateRef: 'template:default/new-service',
        title: 'New service',
        estimateHours: 45,
        estimateSource: 'annotation v1',
        runs: 2,
        countedRuns: 2,
        hours: 85,
      },
      {
        templateRef: 'template:default/small',
        title: 'Small',
        estimateHours: 10,
        estimateSource: 'annotation v1',
        runs: 1,
        countedRuns: 1,
        hours: 10,
      },
    ]);
  });

  it('starts a collection through the injected trigger', async () => {
    const { service, trigger } = await harness();

    await service.triggerCollection();

    expect(trigger).toHaveBeenCalledTimes(1);
  });
});
