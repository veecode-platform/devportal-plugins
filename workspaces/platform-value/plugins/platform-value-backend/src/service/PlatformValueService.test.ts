import { mockServices, TestDatabases } from '@backstage/backend-test-utils';
import { CatalogService } from '@backstage/plugin-catalog-node';
import { catalogServiceMock } from '@backstage/plugin-catalog-node/testUtils';
import {
  BuiltinMeasureId,
  HeadlineResult,
  MeasureCategory,
  MeasureResult,
  Period,
  ValueOverview,
} from '@veecode-platform/backstage-plugin-platform-value-common';
import { ConfiguredMeasure, PlatformValueConfig } from '../config';
import {
  CatalogExcludedUsers,
  ExcludedUsersResolver,
} from '../collectors/ExcludedUsersResolver';
import { HttpQueryCollector } from '../collectors/HttpQueryCollector';
import { ScaffolderRunCollector } from '../collectors/ScaffolderRunCollector';
import {
  CollectedRun,
  DailyQueryCollector,
  DailyReading,
  TemplateRunCollector,
} from '../collectors/types';
import { DatabaseStore } from '../store/DatabaseStore';
import { PlatformValueService } from './PlatformValueService';

const databases = TestDatabases.create({ ids: ['SQLITE_3'] });

const FIRST_DAY = new Date('2026-12-15T12:00:00Z');
const NEXT_DAY = new Date('2026-12-16T12:00:00Z');
const WINDOW: Period = { from: '2026-09-17', to: '2026-12-15' };
const DAY_MS = 24 * 60 * 60 * 1000;

const PROMETHEUS = { baseUrl: 'https://metrics.example.test' };

const SCAFFOLDER_MEASURE_IDS = [
  'time-saved',
  'template-runs',
  'run-duration',
  'runs-without-estimate',
  'template-users',
];

const PILLARS: PlatformValueConfig['pillars'] = {
  'time-saved': {
    headline: 'time-saved',
    supporting: ['runs-without-estimate'],
  },
  'queue-avoided': {
    headline: 'template-runs',
    supporting: ['run-duration', 'template-users'],
  },
  'loss-avoided': { supporting: [] },
  adoption: { supporting: [] },
};

const PROMETHEUS_REQUESTS: ConfiguredMeasure = {
  origin: 'configured',
  id: 'requests',
  title: 'Requests',
  category: 'queue-avoided',
  kind: 'measured',
  unit: 'count',
  source: 'prometheus',
  aggregation: 'sum',
  query: 'sum(increase(requests[1d]))',
};

const FAILED_LOGINS: ConfiguredMeasure = {
  origin: 'configured',
  id: 'failed-logins',
  title: 'Failed logins',
  category: 'loss-avoided',
  kind: 'measured',
  unit: 'count',
  source: 'prometheus',
  aggregation: 'sum',
  query: 'sum(increase(failed_logins[1d]))',
};

function config(
  overrides: Partial<PlatformValueConfig> = {},
): PlatformValueConfig {
  return {
    timeZone: 'UTC',
    lookbackDays: 7,
    backfillDays: 90,
    schedule: { frequency: { hours: 24 }, timeout: { minutes: 30 } },
    staleAfterMs: 2 * DAY_MS,
    excludedUsers: ['user:default/platform-admin'],
    excludedGroups: ['group:default/platform-team'],
    sources: {},
    measures: [],
    pillars: PILLARS,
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
    estimateHours: 45,
    estimateSource: 'annotation v1',
    ...overrides,
  };
}

async function createStore(): Promise<DatabaseStore> {
  const client = await databases.init('SQLITE_3');
  return DatabaseStore.create({
    database: { getClient: async () => client },
    timeZone: 'UTC',
  });
}

const delay = (ms: number) =>
  new Promise<void>(resolve => setTimeout(resolve, ms));

/** A query collector that answers every day with the value 1, unless `readDays` is given. */
function fakeQueryCollector(
  readDays: DailyQueryCollector['readDays'] = async (_measure, days) =>
    days.map(day => ({ day, reading: { status: 'ok', value: 1 } })),
): DailyQueryCollector {
  return { readDays };
}

/** Resolves to the given users, or fails with `error`. */
function fixedExclusions(
  users: string[] = ['user:default/platform-admin'],
  error?: string,
): ExcludedUsersResolver {
  return {
    resolve: async () => {
      if (error !== undefined) {
        throw new Error(error);
      }
      return new Set(users);
    },
  };
}

function serviceWith(
  store: DatabaseStore,
  options: {
    config?: PlatformValueConfig;
    runCollector: TemplateRunCollector;
    queryCollector?: DailyQueryCollector;
    excludedUsers?: ExcludedUsersResolver;
    now: () => Date;
  },
): PlatformValueService {
  return new PlatformValueService({
    store,
    config: options.config ?? config(),
    runCollector: options.runCollector,
    queryCollector: options.queryCollector ?? fakeQueryCollector(),
    excludedUsers: options.excludedUsers ?? fixedExclusions(),
    logger: mockServices.logger.mock(),
    trigger: async () => {},
    now: options.now,
  });
}

/** A service over a fresh database; the test controls the runs collected and the clock. */
async function harness(
  options: {
    config?: PlatformValueConfig;
    readDays?: DailyQueryCollector['readDays'];
    excludedUsers?: ExcludedUsersResolver;
  } = {},
) {
  const store = await createStore();
  let runs: CollectedRun[] = [];
  let clock = FIRST_DAY;
  const excludedSeen: Array<ReadonlySet<string>> = [];
  const runCollector: TemplateRunCollector = {
    collect: async (_period, _known, excludedUsers) => {
      excludedSeen.push(excludedUsers);
      return runs;
    },
  };
  const trigger = jest.fn(async () => {});

  const service = new PlatformValueService({
    store,
    config: options.config ?? config(),
    runCollector,
    queryCollector: fakeQueryCollector(options.readDays),
    excludedUsers: options.excludedUsers ?? fixedExclusions(),
    logger: mockServices.logger.mock(),
    trigger,
    now: () => clock,
  });

  return {
    service,
    store,
    trigger,
    excludedSeen,
    setRuns(next: CollectedRun[]) {
      runs = next;
    },
    setClock(next: Date) {
      clock = next;
    },
  };
}

function vectorResponse(...values: string[]): Response {
  return new Response(
    JSON.stringify({
      status: 'success',
      data: {
        resultType: 'vector',
        result: values.map(value => ({ metric: {}, value: [1, value] })),
      },
    }),
  );
}

/**
 * A service that reads the Prometheus measure through the real HttpQueryCollector,
 * so a failed or empty answer reaches the service as the collector reports it.
 * `respondWith` changes the answer of the source for the next collection.
 */
async function prometheusService() {
  const store = await createStore();
  let clock = FIRST_DAY;
  let respond = (): Response => vectorResponse('1');
  const queryCollector = new HttpQueryCollector({
    sources: { prometheus: PROMETHEUS },
    timeZone: 'UTC',
    logger: mockServices.logger.mock(),
    now: () => clock,
    fetchFn: async () => respond(),
  });
  const service = serviceWith(store, {
    config: config({
      sources: { prometheus: PROMETHEUS },
      measures: [PROMETHEUS_REQUESTS],
      backfillDays: 10,
      lookbackDays: 3,
    }),
    runCollector: { collect: async () => [] },
    queryCollector,
    now: () => clock,
  });
  return {
    service,
    respondWith(next: () => Response) {
      respond = next;
    },
    setClock(next: Date) {
      clock = next;
    },
  };
}

function headlineOf(
  overview: ValueOverview,
  category: MeasureCategory,
): HeadlineResult {
  const pillar = overview.pillars.find(
    candidate => candidate.pillar === category,
  );
  if (pillar === undefined || pillar.state !== 'connected') {
    throw new Error(`the ${category} pillar is not connected`);
  }
  return pillar.headline;
}

function resultOf(overview: ValueOverview, id: string): MeasureResult {
  for (const pillar of overview.pillars) {
    const results: MeasureResult[] =
      pillar.state === 'connected'
        ? [pillar.headline, ...pillar.supporting, ...pillar.more]
        : pillar.measures;
    const found = results.find(result => result.measure.id === id);
    if (found !== undefined) {
      return found;
    }
  }
  throw new Error(`no measure ${id} on the page`);
}

function sumOfRows(overview: ValueOverview, id: BuiltinMeasureId): number {
  return overview.templates.reduce((total, row) => {
    const reading = row.values[id];
    return reading.status === 'ok' ? total + reading.value : total;
  }, 0);
}

async function sourceOf(service: PlatformValueService, id: string) {
  return (await service.getCollection()).sources.find(
    source => source.id === id,
  );
}

/** A source whose collection was aborted: failing, with no success on record. */
const ABORTED_SOURCE = {
  state: 'failing',
  lastError: expect.stringMatching(/aborted/),
  lastSuccessAt: undefined,
};

describe('PlatformValueService', () => {
  it('reports no-data, never zero, before anything was collected', async () => {
    const { service } = await harness({
      config: config({
        sources: { prometheus: PROMETHEUS },
        measures: [PROMETHEUS_REQUESTS],
      }),
    });

    const overview = await service.getOverview(7);

    expect(headlineOf(overview, 'time-saved').period).toEqual({
      reading: { status: 'no-data', reason: 'not-collected' },
      collectedDays: 0,
      days: 7,
    });
    expect(headlineOf(overview, 'queue-avoided').period.reading).toEqual({
      status: 'no-data',
      reason: 'not-collected',
    });
    expect(resultOf(overview, 'requests').period).toEqual({
      reading: { status: 'no-data', reason: 'not-collected' },
      collectedDays: 0,
      days: 7,
    });
    expect(
      overview.collection.sources.map(source => [source.id, source.state]),
    ).toEqual([
      ['scaffolder', 'never-collected'],
      ['prometheus', 'never-collected'],
      ['loki', 'not-configured'],
    ]);
  });

  it('shows a pillar whose headline reads a source that is not configured as not connected', async () => {
    const { service } = await harness({
      config: config({
        pillars: {
          ...PILLARS,
          'loss-avoided': { headline: 'failed-logins', supporting: [] },
        },
        measures: [FAILED_LOGINS],
      }),
    });

    const overview = await service.getOverview(3);

    expect(
      overview.pillars.find(pillar => pillar.pillar === 'loss-avoided'),
    ).toEqual({
      pillar: 'loss-avoided',
      state: 'not-connected',
      reason: 'source-not-configured',
      measures: [
        {
          measure: FAILED_LOGINS,
          period: {
            reading: { status: 'no-data', reason: 'source-not-configured' },
            collectedDays: 0,
            days: 3,
          },
        },
      ],
    });
  });

  it('returns the four pillars in order, each with its headline, supporting and other measures', async () => {
    const { service } = await harness({
      config: config({
        sources: { prometheus: PROMETHEUS },
        measures: [PROMETHEUS_REQUESTS],
      }),
    });

    const overview = await service.getOverview(7);

    expect(overview.pillars.map(pillar => pillar.pillar)).toEqual([
      'time-saved',
      'queue-avoided',
      'loss-avoided',
      'adoption',
    ]);
    expect(overview.pillars.map(pillar => pillar.state)).toEqual([
      'connected',
      'connected',
      'not-connected',
      'not-connected',
    ]);
    expect(overview.pillars[0]).toMatchObject({
      headline: { measure: { id: 'time-saved' } },
      supporting: [{ measure: { id: 'runs-without-estimate' } }],
      more: [],
    });
    expect(overview.pillars[1]).toMatchObject({
      headline: { measure: { id: 'template-runs' } },
      supporting: [
        { measure: { id: 'run-duration' } },
        { measure: { id: 'template-users' } },
      ],
      more: [{ measure: { id: 'requests' } }],
    });
    expect(overview.pillars[2]).toEqual({
      pillar: 'loss-avoided',
      state: 'not-connected',
      reason: 'no-measure',
      measures: [],
    });
    expect(overview.collection).toEqual(await service.getCollection());
  });

  it('takes a pillar binding from config as a whole, replacing the default', async () => {
    const { service } = await harness({
      config: config({
        pillars: {
          ...PILLARS,
          'queue-avoided': {
            headline: 'run-duration',
            supporting: ['template-users'],
          },
        },
      }),
    });

    const overview = await service.getOverview(7);

    expect(overview.pillars[1]).toMatchObject({
      state: 'connected',
      headline: { measure: { id: 'run-duration' } },
      supporting: [{ measure: { id: 'template-users' } }],
      more: [{ measure: { id: 'template-runs' } }],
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
        estimateHours: undefined,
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

    const overview = await service.getOverview(7);

    expect(headlineOf(overview, 'time-saved').period.reading).toEqual({
      status: 'ok',
      value: 45,
    });
    expect(headlineOf(overview, 'queue-avoided').period.reading).toEqual({
      status: 'ok',
      value: 2,
    });
    expect(resultOf(overview, 'run-duration').period.reading).toEqual({
      status: 'ok',
      value: 45,
    });
  });

  it('keeps the estimate frozen at the first collection when the collector reads a new one', async () => {
    const { service, setRuns, setClock } = await harness();
    setRuns([completedRun()]);
    await service.collect();

    setClock(NEXT_DAY);
    setRuns([
      completedRun({
        counting: { counted: true, estimateHours: 50 },
        estimateHours: 50,
        estimateSource: 'annotation v2',
      }),
    ]);
    await service.collect();

    const overview = await service.getOverview(7);

    expect(headlineOf(overview, 'time-saved').period.reading).toEqual({
      status: 'ok',
      value: 45,
    });
    expect(overview.templates).toEqual([
      expect.objectContaining({
        templateRef: 'template:default/new-service',
        estimateHours: 45,
        estimateSource: 'annotation v1',
        values: expect.objectContaining({
          'time-saved': { status: 'ok', value: 45 },
        }),
      }),
    ]);
  });

  it('counts a run collected without an estimate once a later collection reads one', async () => {
    const { service, setRuns, setClock } = await harness();
    setRuns([
      completedRun({
        taskId: 'late-estimate',
        counting: { counted: false, reason: 'no-estimate' },
        estimateHours: undefined,
        estimateSource: undefined,
      }),
    ]);
    await service.collect();

    setClock(NEXT_DAY);
    setRuns([completedRun({ taskId: 'late-estimate' })]);
    await service.collect();

    const overview = await service.getOverview(7);

    expect(headlineOf(overview, 'time-saved').period.reading).toEqual({
      status: 'ok',
      value: 45,
    });
    expect(overview.templates).toEqual([
      expect.objectContaining({
        estimateHours: 45,
        estimateSource: 'annotation v1',
        values: expect.objectContaining({
          'time-saved': { status: 'ok', value: 45 },
          'runs-without-estimate': { status: 'ok', value: 0, outOf: 1 },
        }),
      }),
    ]);
  });

  it('keeps a run by an excluded user out of the count when a later collection reads an estimate', async () => {
    const { service, setRuns, setClock } = await harness();
    setRuns([
      completedRun({
        taskId: 'admin-late',
        createdBy: 'user:default/platform-admin',
        counting: { counted: false, reason: 'excluded-user' },
        estimateHours: undefined,
        estimateSource: undefined,
      }),
    ]);
    await service.collect();

    setClock(NEXT_DAY);
    setRuns([
      completedRun({
        taskId: 'admin-late',
        createdBy: 'user:default/platform-admin',
        counting: { counted: false, reason: 'excluded-user' },
      }),
    ]);
    await service.collect();

    const overview = await service.getOverview(7);

    expect(headlineOf(overview, 'time-saved').period.reading).toEqual({
      status: 'ok',
      value: 0,
    });
  });

  it('counts the estimate a run started with, not the one the template has when the run completes', async () => {
    const { service, setRuns, setClock } = await harness();
    setRuns([
      completedRun({
        taskId: 'started-first',
        status: 'processing',
        completedAt: undefined,
        durationMinutes: undefined,
        counting: { counted: false, reason: 'not-completed' },
        estimateHours: 2,
        estimateSource: 'snapshot owner',
      }),
    ]);
    await service.collect();

    setClock(NEXT_DAY);
    setRuns([
      completedRun({
        taskId: 'started-first',
        counting: { counted: true, estimateHours: 5 },
        estimateHours: 5,
        estimateSource: 'catalog owner',
      }),
    ]);
    await service.collect();

    const overview = await service.getOverview(7);

    expect(headlineOf(overview, 'time-saved').period.reading).toEqual({
      status: 'ok',
      value: 2,
    });
    expect(overview.templates).toEqual([
      expect.objectContaining({
        estimateHours: 2,
        estimateSource: 'snapshot owner',
        values: expect.objectContaining({
          'time-saved': { status: 'ok', value: 2 },
        }),
      }),
    ]);
  });

  it('takes a template estimate from its latest run that has one, counted or not', async () => {
    const { service, setRuns } = await harness();
    setRuns([
      completedRun({
        taskId: 'earlier',
        createdAt: '2026-12-14T09:00:00.000Z',
        estimateHours: 40,
        estimateSource: 'annotation v0',
        counting: { counted: true, estimateHours: 40 },
      }),
      completedRun({
        taskId: 'waiting',
        status: 'open',
        createdAt: '2026-12-14T11:00:00.000Z',
        completedAt: undefined,
        durationMinutes: undefined,
        counting: { counted: false, reason: 'not-completed' },
        estimateHours: 12,
        estimateSource: 'open owner',
      }),
    ]);
    await service.collect();

    const overview = await service.getOverview(7);

    expect(overview.templates).toEqual([
      expect.objectContaining({
        estimateHours: 12,
        estimateSource: 'open owner',
        values: expect.objectContaining({
          'template-runs': { status: 'ok', value: 1 },
          'time-saved': { status: 'ok', value: 40 },
        }),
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
    const service = serviceWith(store, {
      runCollector,
      now: () => FIRST_DAY,
    });

    await service.collect();
    await expect(service.collect()).resolves.toBeUndefined();

    const overview = await service.getOverview(7);
    expect(
      overview.collection.sources.find(source => source.id === 'scaffolder'),
    ).toEqual({
      id: 'scaffolder',
      state: 'failing',
      lastRunAt: FIRST_DAY.toISOString(),
      lastSuccessAt: FIRST_DAY.toISOString(),
      lastError: 'catalog unreachable',
      coveredFrom: '2026-09-17',
      measureIds: SCAFFOLDER_MEASURE_IDS,
    });
    expect(headlineOf(overview, 'time-saved').period.reading).toEqual({
      status: 'ok',
      value: 45,
    });
  });

  it('records a failed collection of runs without the user and password of an address in its error', async () => {
    const service = serviceWith(await createStore(), {
      runCollector: {
        collect: async () => {
          throw new Error(
            'no answer from http://reader:s3cret@example.com/api',
          );
        },
      },
      now: () => FIRST_DAY,
    });

    await service.collect();

    expect(await sourceOf(service, 'scaffolder')).toMatchObject({
      lastError: 'no answer from http://example.com/api',
    });
  });

  it('reads the whole backfill window for template runs on every collection', async () => {
    const store = await createStore();
    const periods: Period[] = [];
    let clock = FIRST_DAY;
    const service = serviceWith(store, {
      config: config({ backfillDays: 90, lookbackDays: 7 }),
      runCollector: {
        collect: async period => {
          periods.push(period);
          return [];
        },
      },
      now: () => clock,
    });

    await service.collect();
    clock = NEXT_DAY;
    await service.collect();

    expect(periods).toEqual([
      { from: '2026-09-17', to: '2026-12-15' },
      { from: '2026-09-18', to: '2026-12-16' },
    ]);
  });

  it('re-reads the backfill days that failed or have no data, and skips the older days that have data', async () => {
    const requested: string[][] = [];
    const { service, setClock } = await harness({
      config: config({
        sources: { prometheus: PROMETHEUS },
        measures: [PROMETHEUS_REQUESTS],
        backfillDays: 10,
        lookbackDays: 3,
      }),
      readDays: async (_measure, days) => {
        requested.push(days);
        return days.map(
          (day): DailyReading =>
            requested.length === 1 && day <= '2026-12-08'
              ? { day, reading: { status: 'error', message: 'timeout' } }
              : { day, reading: { status: 'ok', value: 1 } },
        );
      },
    });

    await service.collect();
    setClock(NEXT_DAY);
    await service.collect();

    expect(requested[0]).toHaveLength(10);
    expect(requested[1]).toEqual([
      '2026-12-07',
      '2026-12-08',
      '2026-12-14',
      '2026-12-15',
      '2026-12-16',
    ]);
  });

  it('sums the days with data, skips days without data, and keeps the readings of a failed source', async () => {
    const { service, respondWith } = await prometheusService();

    await service.collect();
    expect(resultOf(await service.getOverview(7), 'requests').period).toEqual({
      reading: { status: 'ok', value: 6 },
      collectedDays: 6,
      days: 7,
    });

    respondWith(() => new Response('upstream unavailable', { status: 503 }));
    await service.collect();

    const overview = await service.getOverview(7);
    expect(resultOf(overview, 'requests').period.reading).toEqual({
      status: 'ok',
      value: 6,
    });
    expect(
      overview.collection.sources.find(source => source.id === 'prometheus'),
    ).toMatchObject({
      state: 'failing',
      lastError: 'HTTP 503: upstream unavailable',
      lastSuccessAt: FIRST_DAY.toISOString(),
      measureIds: ['requests'],
    });
  });

  it('keeps the ok reading of a day when a later read finds no series for it', async () => {
    const { service, respondWith } = await prometheusService();

    await service.collect();
    respondWith(() => vectorResponse());
    await service.collect();

    const overview = await service.getOverview(7);
    expect(resultOf(overview, 'requests').period.reading).toEqual({
      status: 'ok',
      value: 6,
    });
    expect(
      overview.collection.sources.find(source => source.id === 'prometheus'),
    ).toMatchObject({ state: 'up-to-date', lastError: undefined });
  });

  it('stops a collection once its signal is aborted, and records the abort as the source error', async () => {
    const store = await createStore();
    const controller = new AbortController();
    let requests = 0;
    const fetchFn: typeof fetch = async (_input, init) => {
      requests += 1;
      // The scheduler aborts while the first request is in flight.
      controller.abort();
      if (init?.signal?.aborted) {
        throw init.signal.reason;
      }
      return vectorResponse('1');
    };
    const service = serviceWith(store, {
      config: config({
        sources: { prometheus: PROMETHEUS },
        measures: [PROMETHEUS_REQUESTS],
        backfillDays: 10,
        lookbackDays: 3,
      }),
      runCollector: { collect: async () => [] },
      queryCollector: new HttpQueryCollector({
        sources: { prometheus: PROMETHEUS },
        timeZone: 'UTC',
        logger: mockServices.logger.mock(),
        now: () => FIRST_DAY,
        fetchFn,
      }),
      now: () => FIRST_DAY,
    });

    await service.collect(controller.signal);

    expect(await sourceOf(service, 'prometheus')).toMatchObject(ABORTED_SOURCE);
    expect(requests).toBeLessThan(10);
  });

  it('stores no run of a collection that aborted while its runs were being read', async () => {
    const store = await createStore();
    const controller = new AbortController();
    const service = serviceWith(store, {
      runCollector: {
        collect: async () => {
          // A collector that does not check the signal still returns its runs.
          controller.abort();
          return [completedRun({ taskId: 'read-after-abort' })];
        },
      },
      now: () => FIRST_DAY,
    });

    await service.collect(controller.signal);

    expect(await store.getRuns(WINDOW)).toEqual([]);
    expect(await sourceOf(service, 'scaffolder')).toMatchObject(ABORTED_SOURCE);
  });

  it('records no scaffolder success for a collection that aborted after storing its runs', async () => {
    const store = await createStore();
    const controller = new AbortController();
    const upsertRuns = store.upsertRuns.bind(store);
    jest
      .spyOn(store, 'upsertRuns')
      .mockImplementation(async (runs, collectedAt) => {
        await upsertRuns(runs, collectedAt);
        controller.abort();
      });
    const service = serviceWith(store, {
      runCollector: { collect: async () => [completedRun()] },
      now: () => FIRST_DAY,
    });

    await service.collect(controller.signal);

    expect(await sourceOf(service, 'scaffolder')).toMatchObject(ABORTED_SOURCE);
  });

  it('stores no reading of a collection that aborted while its readings were being read', async () => {
    const store = await createStore();
    const controller = new AbortController();
    const service = serviceWith(store, {
      config: config({
        sources: { prometheus: PROMETHEUS },
        measures: [PROMETHEUS_REQUESTS],
        backfillDays: 3,
        lookbackDays: 3,
      }),
      runCollector: { collect: async () => [] },
      queryCollector: fakeQueryCollector(async (_measure, days) => {
        controller.abort();
        return days.map(day => ({ day, reading: { status: 'ok', value: 1 } }));
      }),
      now: () => FIRST_DAY,
    });

    await service.collect(controller.signal);

    expect(resultOf(await service.getOverview(3), 'requests').period).toEqual({
      reading: { status: 'no-data', reason: 'not-collected' },
      collectedDays: 0,
      days: 3,
    });
    expect(await sourceOf(service, 'prometheus')).toMatchObject({
      lastError: expect.stringMatching(/aborted/),
    });
  });

  it('ends a collection whose catalog call never answers once its signal aborts, and stores nothing', async () => {
    const store = await createStore();
    const controller = new AbortController();
    const catalog = Object.assign(catalogServiceMock({ entities: [] }), {
      getEntities: () => new Promise<never>(() => {}),
    }) as CatalogService;
    const service = serviceWith(store, {
      excludedUsers: new CatalogExcludedUsers({
        auth: mockServices.auth(),
        catalog,
        excludedUsers: [],
        excludedGroups: ['group:default/platform-team'],
      }),
      runCollector: new ScaffolderRunCollector({
        auth: mockServices.auth(),
        discovery: mockServices.discovery(),
        catalog,
        logger: mockServices.logger.mock(),
        timeZone: 'UTC',
        fetchFn: async () =>
          new Response(
            JSON.stringify({
              tasks: [
                {
                  id: 'waiting-task',
                  status: 'processing',
                  createdAt: '2026-12-15T09:00:00Z',
                  createdBy: 'user:default/ana',
                  spec: {
                    templateInfo: { entityRef: 'template:default/new-service' },
                  },
                },
              ],
            }),
          ),
      }),
      now: () => FIRST_DAY,
    });

    const collection = service.collect(controller.signal);
    await delay(10);
    controller.abort();
    await collection;

    expect(await store.getRuns(WINDOW)).toEqual([]);
    expect(await sourceOf(service, 'scaffolder')).toMatchObject(ABORTED_SOURCE);
  });

  describe('a collection that is overtaken by a newer one', () => {
    const OLDER = new Date('2026-12-15T12:00:00Z');
    const NEWER = new Date('2026-12-15T12:30:00Z');

    /**
     * The older collection reads the task while it is processing and stalls.
     * The newer collection completes the task while the older one is stalled;
     * then the older one resumes.
     */
    async function overtaken(options: { abortOlder: boolean }) {
      const store = await createStore();
      const olderController = new AbortController();
      let resume!: () => void;
      const stalled = new Promise<void>(resolve => {
        resume = resolve;
      });
      const older = serviceWith(store, {
        runCollector: {
          collect: async () => {
            await stalled;
            return [
              completedRun({
                taskId: 'task-1',
                status: 'processing',
                completedAt: undefined,
                durationMinutes: undefined,
                counting: { counted: false, reason: 'not-completed' },
              }),
            ];
          },
        },
        now: () => OLDER,
      });
      const olderCollection = older.collect(olderController.signal);
      if (options.abortOlder) {
        olderController.abort();
      }

      const newer = serviceWith(store, {
        runCollector: {
          collect: async () => [completedRun({ taskId: 'task-1' })],
        },
        now: () => NEWER,
      });
      await newer.collect();

      resume();
      await olderCollection;
      return { store, newer };
    }

    it.each([
      { how: 'resumes after its signal aborted', abortOlder: true },
      { how: 'finishes without an abort', abortOlder: false },
    ])(
      'keeps the newer completed run and the newer success when the older collection $how',
      async ({ abortOlder }) => {
        const { store, newer } = await overtaken({ abortOlder });

        const overview = await newer.getOverview(7);
        expect(headlineOf(overview, 'time-saved').period.reading).toEqual({
          status: 'ok',
          value: 45,
        });
        expect(overview.templates).toEqual([
          expect.objectContaining({
            values: expect.objectContaining({
              'template-runs': { status: 'ok', value: 1 },
            }),
          }),
        ]);
        expect((await store.getSourceStatuses()).get('scaffolder')).toEqual({
          lastRunAt: NEWER.toISOString(),
          lastSuccessAt: NEWER.toISOString(),
          coverage: [{ from: '2026-09-17', through: NEWER.toISOString() }],
        });
      },
    );
  });

  it.each([
    {
      name: 'does not cover a day that the previous collection read before the day ended, with a one-day backfill',
      backfillDays: 1,
      buckets: [
        { status: 'no-data', reason: 'not-collected' },
        { status: 'ok', value: 1 },
      ],
    },
    {
      name: 'covers a day that the next collection read in full, with a two-day backfill',
      backfillDays: 2,
      buckets: [
        { status: 'ok', value: 1 },
        { status: 'ok', value: 1 },
      ],
    },
  ])('$name', async ({ backfillDays, buckets }) => {
    const { service, setRuns, setClock } = await harness({
      config: config({ backfillDays }),
    });
    setRuns([
      completedRun({
        taskId: 'day-14',
        day: '2026-12-14',
        createdAt: '2026-12-14T09:00:00.000Z',
      }),
    ]);
    setClock(new Date('2026-12-14T10:00:00Z'));
    await service.collect();

    setRuns([
      completedRun({
        taskId: 'day-15',
        day: '2026-12-15',
        createdAt: '2026-12-15T09:00:00.000Z',
      }),
    ]);
    setClock(new Date('2026-12-15T10:00:00Z'));
    await service.collect();

    const headline = headlineOf(await service.getOverview(2), 'queue-avoided');

    expect(headline.buckets.map(bucket => bucket.reading)).toEqual(buckets);
  });

  it('covers a day only once a successful collection ran after the day ended', async () => {
    const store = await createStore();
    let clock = FIRST_DAY;
    let failing = false;
    const service = serviceWith(store, {
      runCollector: {
        collect: async () => {
          if (failing) {
            throw new Error('catalog unreachable');
          }
          return [
            completedRun({
              taskId: 'day-15',
              day: '2026-12-15',
              createdAt: '2026-12-15T09:00:00.000Z',
            }),
          ];
        },
      },
      now: () => clock,
    });
    await service.collect();

    clock = NEXT_DAY;
    failing = true;
    await service.collect();

    expect(
      headlineOf(await service.getOverview(2), 'queue-avoided').buckets.map(
        bucket => bucket.reading,
      ),
    ).toEqual([
      { status: 'no-data', reason: 'not-collected' },
      { status: 'no-data', reason: 'not-collected' },
    ]);

    failing = false;
    await service.collect();

    expect(
      headlineOf(await service.getOverview(2), 'queue-avoided').buckets.map(
        bucket => bucket.reading,
      ),
    ).toEqual([
      { status: 'ok', value: 1 },
      { status: 'ok', value: 0 },
    ]);
  });

  it('counts only the covered days in a period and reads the days before the coverage as not collected', async () => {
    const { service, setRuns } = await harness({
      config: config({ backfillDays: 3 }),
    });
    setRuns([completedRun()]);
    await service.collect();

    const headline = headlineOf(await service.getOverview(7), 'time-saved');

    expect(headline.measure).toMatchObject({ id: 'time-saved', unit: 'hours' });
    expect(headline.period).toEqual({
      reading: { status: 'ok', value: 45 },
      collectedDays: 3,
      days: 7,
    });
    expect(
      headline.buckets.map(({ from, reading }) => ({ day: from, reading })),
    ).toEqual([
      ...['2026-12-09', '2026-12-10', '2026-12-11', '2026-12-12'].map(day => ({
        day,
        reading: { status: 'no-data', reason: 'not-collected' },
      })),
      { day: '2026-12-13', reading: { status: 'ok', value: 0 } },
      { day: '2026-12-14', reading: { status: 'ok', value: 45 } },
      { day: '2026-12-15', reading: { status: 'ok', value: 0 } },
    ]);
  });

  it('reads time saved as no-data when completed runs have no estimate, and as zero when no run is eligible', async () => {
    const { service, setRuns } = await harness();
    setRuns([
      completedRun({
        taskId: 'no-estimate',
        counting: { counted: false, reason: 'no-estimate' },
        estimateHours: undefined,
        estimateSource: undefined,
      }),
    ]);
    await service.collect();

    const headline = headlineOf(await service.getOverview(3), 'time-saved');

    expect(headline.period.reading).toEqual({
      status: 'no-data',
      reason: 'no-estimate',
    });
    expect(
      headline.buckets.map(({ from, reading }) => ({ day: from, reading })),
    ).toEqual([
      { day: '2026-12-13', reading: { status: 'ok', value: 0 } },
      {
        day: '2026-12-14',
        reading: { status: 'no-data', reason: 'no-estimate' },
      },
      { day: '2026-12-15', reading: { status: 'ok', value: 0 } },
    ]);
  });

  it('reads time saved as a real zero when no completed run is eligible', async () => {
    const { service, setRuns } = await harness();
    setRuns([
      completedRun({
        status: 'failed',
        durationMinutes: undefined,
        counting: { counted: false, reason: 'not-completed' },
      }),
    ]);
    await service.collect();

    const headline = headlineOf(await service.getOverview(2), 'time-saved');

    expect(headline.period.reading).toEqual({ status: 'ok', value: 0 });
    expect(headline.buckets.map(bucket => bucket.reading)).toEqual([
      { status: 'ok', value: 0 },
      { status: 'ok', value: 0 },
    ]);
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

    const overview = await service.getOverview(7);

    expect(resultOf(overview, 'run-duration').period.reading).toEqual({
      status: 'no-data',
      reason: 'no-runs',
    });
  });

  it('reads a covered day without an eligible run as no-data for a median, not as zero', async () => {
    const { service, setRuns } = await harness({
      config: config({
        pillars: {
          ...PILLARS,
          'queue-avoided': { headline: 'run-duration', supporting: [] },
        },
      }),
    });
    setRuns([completedRun()]);
    await service.collect();

    const headline = headlineOf(await service.getOverview(2), 'queue-avoided');

    expect(headline.period).toEqual({
      reading: { status: 'ok', value: 30 },
      collectedDays: 2,
      days: 2,
    });
    expect(
      headline.buckets.map(({ from, reading }) => ({ day: from, reading })),
    ).toEqual([
      { day: '2026-12-14', reading: { status: 'ok', value: 30 } },
      { day: '2026-12-15', reading: { status: 'no-data', reason: 'no-runs' } },
    ]);
  });

  it('gives each template one row over the period, with its newest title and estimate', async () => {
    const { service, setRuns } = await harness();
    setRuns([
      completedRun({
        taskId: 'older',
        day: '2026-12-13',
        createdAt: '2026-12-13T09:00:00.000Z',
        templateTitle: 'Old title',
        counting: { counted: true, estimateHours: 40 },
        estimateHours: 40,
        estimateSource: 'annotation v0',
      }),
      completedRun({ taskId: 'newer', createdAt: '2026-12-14T09:00:00.000Z' }),
      completedRun({
        taskId: 'small',
        templateRef: 'template:default/small',
        templateTitle: 'Small',
        createdAt: '2026-12-14T11:00:00.000Z',
        counting: { counted: true, estimateHours: 10 },
        estimateHours: 10,
      }),
    ]);
    await service.collect();

    const overview = await service.getOverview(7);

    expect(overview.rules.excludedGroups).toEqual([
      'group:default/platform-team',
    ]);
    expect(headlineOf(overview, 'time-saved').period.reading).toEqual({
      status: 'ok',
      value: 95,
    });
    expect(overview.templates).toEqual([
      {
        templateRef: 'template:default/new-service',
        title: 'New service',
        estimateHours: 45,
        estimateSource: 'annotation v1',
        values: expect.objectContaining({
          'time-saved': { status: 'ok', value: 85 },
          'template-runs': { status: 'ok', value: 2 },
        }),
      },
      {
        templateRef: 'template:default/small',
        title: 'Small',
        estimateHours: 10,
        estimateSource: 'annotation v1',
        values: expect.objectContaining({
          'time-saved': { status: 'ok', value: 10 },
          'template-runs': { status: 'ok', value: 1 },
        }),
      },
    ]);
  });

  it('breaks the time saved down into the runs of covered days only, as the total counts them', async () => {
    const { service, setRuns, setClock } = await harness();
    // Collected at 06:00 on 14 Dec: 13 Dec is covered, 14 Dec is not yet.
    setClock(new Date('2026-12-14T06:00:00Z'));
    setRuns([
      completedRun({
        taskId: 'covered-13',
        day: '2026-12-13',
        createdAt: '2026-12-13T09:00:00.000Z',
        completedAt: '2026-12-13T09:30:00.000Z',
      }),
      completedRun({
        taskId: 'uncovered-14',
        day: '2026-12-14',
        createdAt: '2026-12-14T05:00:00.000Z',
        completedAt: '2026-12-14T05:30:00.000Z',
      }),
    ]);
    await service.collect();

    // Just after midnight on 15 Dec, no collection has run since 14 Dec ended.
    setClock(new Date('2026-12-15T00:05:00Z'));
    const overview = await service.getOverview(3);

    expect(headlineOf(overview, 'time-saved').period.reading).toEqual({
      status: 'ok',
      value: 45,
    });
    expect(overview.templates).toEqual([
      expect.objectContaining({
        values: expect.objectContaining({
          'template-runs': { status: 'ok', value: 1 },
          'time-saved': { status: 'ok', value: 45 },
        }),
      }),
    ]);
  });

  it('keeps the headline sums equal to the template rows, and the trend buckets equal to the period', async () => {
    const { service, setRuns } = await harness({
      config: config({ backfillDays: 3 }),
    });
    setRuns([
      completedRun({
        taskId: 'a-13',
        day: '2026-12-13',
        createdAt: '2026-12-13T09:00:00.000Z',
      }),
      completedRun({
        taskId: 'b-14',
        day: '2026-12-14',
        createdAt: '2026-12-14T09:00:00.000Z',
        templateRef: 'template:default/small',
        templateTitle: 'Small',
        counting: { counted: true, estimateHours: 10 },
        estimateHours: 10,
      }),
      completedRun({
        taskId: 'c-14',
        day: '2026-12-14',
        createdAt: '2026-12-14T10:00:00.000Z',
        createdBy: 'user:default/bob',
        counting: { counted: false, reason: 'no-estimate' },
        estimateHours: undefined,
        estimateSource: undefined,
      }),
      completedRun({
        taskId: 'd-15',
        day: '2026-12-15',
        createdAt: '2026-12-15T08:00:00.000Z',
        templateRef: 'template:default/small',
        templateTitle: 'Small',
        counting: { counted: true, estimateHours: 10 },
        estimateHours: 10,
      }),
    ]);
    await service.collect();

    const overview = await service.getOverview(7);
    const timeSaved = headlineOf(overview, 'time-saved');
    const runs = headlineOf(overview, 'queue-avoided');

    expect(timeSaved.period.reading).toEqual({ status: 'ok', value: 65 });
    expect(sumOfRows(overview, 'time-saved')).toBe(65);
    expect(runs.period.reading).toEqual({ status: 'ok', value: 4 });
    expect(sumOfRows(overview, 'template-runs')).toBe(4);

    expect(timeSaved.buckets.map(bucket => [bucket.from, bucket.to])).toEqual(
      [
        '2026-12-09',
        '2026-12-10',
        '2026-12-11',
        '2026-12-12',
        '2026-12-13',
        '2026-12-14',
        '2026-12-15',
      ].map(day => [day, day]),
    );
    const bucketSum = timeSaved.buckets.reduce(
      (total, bucket) =>
        bucket.reading.status === 'ok' ? total + bucket.reading.value : total,
      0,
    );
    expect(bucketSum).toBe(65);
  });

  it.each([
    {
      name: 'compares a 28-day period with the 28 days before it when both were read',
      backfillDays: 90,
      comparison: { status: 'ok' },
    },
    {
      name: 'leaves the comparison unavailable when the previous window starts before the coverage',
      backfillDays: 28,
      comparison: { status: 'unavailable', reason: 'previous-incomplete' },
    },
  ])('$name', async ({ backfillDays, comparison }) => {
    const { service } = await harness({
      config: config({ backfillDays }),
    });
    await service.collect();

    const headline = headlineOf(await service.getOverview(28), 'queue-avoided');

    expect(headline.comparison).toMatchObject(comparison);
  });

  it('reports each source that is configured on every collection, in order, and a source without measures has no coverage', async () => {
    const store = await createStore();
    const service = serviceWith(store, {
      config: config({
        sources: {
          prometheus: PROMETHEUS,
          loki: { baseUrl: 'https://loki.example.test' },
        },
        measures: [],
      }),
      runCollector: { collect: async () => [] },
      now: () => FIRST_DAY,
    });
    const recordSourceRun = jest.spyOn(store, 'recordSourceRun');

    await service.collect();

    expect(recordSourceRun.mock.calls.map(([source]) => source)).toEqual([
      'scaffolder',
      'prometheus',
      'loki',
    ]);
    expect(await service.getCollection()).toEqual({
      state: 'up-to-date',
      configuredSources: 3,
      totalSources: 3,
      lastSuccessAt: FIRST_DAY.toISOString(),
      sources: [
        {
          id: 'scaffolder',
          state: 'up-to-date',
          lastRunAt: FIRST_DAY.toISOString(),
          lastSuccessAt: FIRST_DAY.toISOString(),
          lastError: undefined,
          coveredFrom: '2026-09-17',
          measureIds: SCAFFOLDER_MEASURE_IDS,
        },
        {
          id: 'prometheus',
          state: 'up-to-date',
          lastRunAt: FIRST_DAY.toISOString(),
          lastSuccessAt: FIRST_DAY.toISOString(),
          lastError: undefined,
          coveredFrom: undefined,
          measureIds: [],
        },
        {
          id: 'loki',
          state: 'up-to-date',
          lastRunAt: FIRST_DAY.toISOString(),
          lastSuccessAt: FIRST_DAY.toISOString(),
          lastError: undefined,
          coveredFrom: undefined,
          measureIds: [],
        },
      ],
    });
  });

  it('reports a source as stale once its last success is older than the stale threshold', async () => {
    const { service, setClock } = await harness();
    await service.collect();

    setClock(new Date(FIRST_DAY.getTime() + 47 * 60 * 60 * 1000));
    expect((await service.getCollection()).state).toBe('up-to-date');

    setClock(new Date(FIRST_DAY.getTime() + 49 * 60 * 60 * 1000));
    const collection = await service.getCollection();
    expect(collection.state).toBe('stale');
    expect(collection.sources[0]).toMatchObject({
      id: 'scaffolder',
      state: 'stale',
    });
  });

  it('starts a collection through the injected trigger', async () => {
    const { service, trigger } = await harness();

    await service.triggerCollection();

    expect(trigger).toHaveBeenCalledTimes(1);
  });
});

describe('PlatformValueService excluded users', () => {
  const OWNERS_COST: ConfiguredMeasure = {
    ...PROMETHEUS_REQUESTS,
    id: 'business-apps-cost',
    query:
      'sum(cost * on(namespace) group_left kube_namespace_labels{label_example_com_owner!~"$excludedOwners"})',
  };

  function withOwnersMeasure() {
    return config({
      sources: { prometheus: PROMETHEUS },
      measures: [OWNERS_COST, PROMETHEUS_REQUESTS],
      backfillDays: 3,
      lookbackDays: 1,
    });
  }

  it('reads the excluded users once and gives the same set to the runs and to every query that asks for them', async () => {
    const queries: string[] = [];
    let resolutions = 0;
    const { service, excludedSeen } = await harness({
      config: withOwnersMeasure(),
      excludedUsers: {
        resolve: async () => {
          resolutions += 1;
          return new Set(['user:default/bob', 'user:default/alice']);
        },
      },
      readDays: async (measure, days) => {
        queries.push(measure.query);
        return days.map(day => ({ day, reading: { status: 'ok', value: 1 } }));
      },
    });

    await service.collect();

    expect(resolutions).toBe(1);
    expect(excludedSeen.map(users => [...users].sort())).toEqual([
      ['user:default/alice', 'user:default/bob'],
    ]);
    expect(queries).toEqual([
      'sum(cost * on(namespace) group_left kube_namespace_labels{label_example_com_owner!~"(?i)alice|bob"})',
      PROMETHEUS_REQUESTS.query,
    ]);
  });

  it('fails the runs and the queries that ask for the excluded users when they cannot be read, and still reads the other queries', async () => {
    const queries: string[] = [];
    const { service, store } = await harness({
      config: withOwnersMeasure(),
      excludedUsers: fixedExclusions([], 'catalog unreachable'),
      readDays: async (measure, days) => {
        queries.push(measure.query);
        return days.map(day => ({ day, reading: { status: 'ok', value: 1 } }));
      },
    });

    await service.collect();

    expect(queries).toEqual([PROMETHEUS_REQUESTS.query]);
    expect(await store.getReadings(OWNERS_COST.id, WINDOW)).toEqual([]);
    expect(await sourceOf(service, 'scaffolder')).toMatchObject({
      state: 'failing',
      lastError: 'reading the excluded users failed: catalog unreachable',
    });
    expect(await sourceOf(service, 'prometheus')).toMatchObject({
      lastError: 'reading the excluded users failed: catalog unreachable',
    });
  });

  it('keeps a completed run counted when its creator joins an excluded group later', async () => {
    const { service, setRuns, setClock } = await harness();
    setRuns([completedRun({ taskId: 'before-joining' })]);
    await service.collect();

    setClock(NEXT_DAY);
    setRuns([
      completedRun({
        taskId: 'before-joining',
        counting: { counted: false, reason: 'excluded-user' },
      }),
    ]);
    await service.collect();

    expect(
      headlineOf(await service.getOverview(7), 'time-saved').period.reading,
    ).toEqual({ status: 'ok', value: 45 });
  });

  it('keeps a completed run excluded when its creator leaves the excluded group later', async () => {
    const { service, setRuns, setClock } = await harness();
    setRuns([
      completedRun({
        taskId: 'while-member',
        counting: { counted: false, reason: 'excluded-user' },
      }),
    ]);
    await service.collect();

    setClock(NEXT_DAY);
    setRuns([completedRun({ taskId: 'while-member' })]);
    await service.collect();

    expect(
      headlineOf(await service.getOverview(7), 'time-saved').period.reading,
    ).toEqual({ status: 'ok', value: 0 });
  });

  it('decides the exclusion of a run when it is first stored as completed', async () => {
    const { service, setRuns, setClock } = await harness();
    setRuns([
      completedRun({
        taskId: 'still-running',
        status: 'processing',
        completedAt: undefined,
        durationMinutes: undefined,
        counting: { counted: false, reason: 'not-completed' },
      }),
    ]);
    await service.collect();

    setClock(NEXT_DAY);
    setRuns([
      completedRun({
        taskId: 'still-running',
        counting: { counted: false, reason: 'excluded-user' },
      }),
    ]);
    await service.collect();

    expect(
      headlineOf(await service.getOverview(7), 'time-saved').period.reading,
    ).toEqual({ status: 'ok', value: 0 });
  });
});
