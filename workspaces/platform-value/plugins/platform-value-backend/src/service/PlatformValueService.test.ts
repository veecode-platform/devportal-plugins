import { mockServices, TestDatabases } from '@backstage/backend-test-utils';
import { NotFoundError } from '@backstage/errors';
import { CatalogService } from '@backstage/plugin-catalog-node';
import { catalogServiceMock } from '@backstage/plugin-catalog-node/testUtils';
import { Period } from '@veecode-platform/backstage-plugin-platform-value-common';
import { PlatformValueConfig } from '../config';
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

const NO_ESTIMATE_REASON =
  'no completed run has a time estimate; add the veecode.io/time-saved annotation to the template';

const PROMETHEUS = { baseUrl: 'https://metrics.example.test' };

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

function serviceWith(
  store: DatabaseStore,
  options: {
    config?: PlatformValueConfig;
    runCollector: TemplateRunCollector;
    queryCollector?: DailyQueryCollector;
    now: () => Date;
  },
): PlatformValueService {
  return new PlatformValueService({
    store,
    config: options.config ?? config(),
    runCollector: options.runCollector,
    queryCollector: options.queryCollector ?? fakeQueryCollector(),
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
  } = {},
) {
  const store = await createStore();
  let runs: CollectedRun[] = [];
  let clock = FIRST_DAY;
  const runCollector: TemplateRunCollector = {
    collect: async () => runs,
  };
  const trigger = jest.fn(async () => {});

  const service = new PlatformValueService({
    store,
    config: options.config ?? config(),
    runCollector,
    queryCollector: fakeQueryCollector(options.readDays),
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

describe('PlatformValueService', () => {
  it('reports no-data, never zero, before anything was collected', async () => {
    const { service } = await harness({
      config: config({
        sources: { prometheus: PROMETHEUS },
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
        estimateHours: 50,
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

  it('keeps a run collected without an estimate without one when a later collection reads one', async () => {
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

    const detail = await service.getTimeSaved(7);

    expect(detail.total).toEqual({
      status: 'no-data',
      reason: NO_ESTIMATE_REASON,
    });
    expect(detail.templates).toEqual([
      expect.objectContaining({ countedRuns: 0, runs: 1 }),
    ]);
    expect(detail.templates[0].estimateHours).toBeUndefined();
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

    const detail = await service.getTimeSaved(7);

    expect(detail.total).toEqual({ status: 'ok', value: 2 });
    expect(detail.templates).toEqual([
      expect.objectContaining({
        estimateHours: 2,
        estimateSource: 'snapshot owner',
        hours: 2,
      }),
    ]);
  });

  it('takes a template estimate from its latest run that has one, counted or not', async () => {
    const { service, setRuns } = await harness();
    setRuns([
      completedRun({
        taskId: 'waiting',
        status: 'open',
        completedAt: undefined,
        durationMinutes: undefined,
        counting: { counted: false, reason: 'not-completed' },
        estimateHours: 12,
        estimateSource: 'open owner',
      }),
    ]);
    await service.collect();

    const detail = await service.getTimeSaved(7);

    expect(detail.templates).toEqual([
      expect.objectContaining({
        estimateHours: 12,
        estimateSource: 'open owner',
        runs: 1,
        countedRuns: 0,
        hours: 0,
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

    const summary = await service.getSummary(7);
    expect(summary.sources.find(source => source.id === 'scaffolder')).toEqual({
      id: 'scaffolder',
      configured: true,
      lastRunAt: FIRST_DAY.toISOString(),
      lastSuccessAt: FIRST_DAY.toISOString(),
      lastError: 'catalog unreachable',
      coveredFrom: '2026-09-17',
    });
    expect(summary.measures.find(m => m.id === 'time-saved')?.reading).toEqual({
      status: 'ok',
      value: 45,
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
    expect(
      (await service.getSummary(7)).measures.find(m => m.id === 'requests'),
    ).toMatchObject({
      reading: { status: 'ok', value: 6 },
      daysWithData: 6,
      daysInPeriod: 7,
    });

    respondWith(() => new Response('upstream unavailable', { status: 503 }));
    await service.collect();

    const summary = await service.getSummary(7);
    expect(summary.measures.find(m => m.id === 'requests')).toMatchObject({
      reading: { status: 'ok', value: 6 },
      daysWithData: 6,
    });
    expect(
      summary.sources.find(source => source.id === 'prometheus'),
    ).toMatchObject({
      configured: true,
      lastError: 'HTTP 503: upstream unavailable',
      lastSuccessAt: FIRST_DAY.toISOString(),
    });
  });

  it('keeps the ok reading of a day when a later read finds no series for it', async () => {
    const { service, respondWith } = await prometheusService();

    await service.collect();
    respondWith(() => vectorResponse());
    await service.collect();

    const summary = await service.getSummary(7);
    expect(summary.measures.find(m => m.id === 'requests')).toMatchObject({
      reading: { status: 'ok', value: 6 },
      daysWithData: 6,
    });
    expect(
      summary.sources.find(source => source.id === 'prometheus'),
    ).toMatchObject({ lastError: undefined });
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

    const summary = await service.getSummary(7);
    expect(
      summary.sources.find(source => source.id === 'prometheus'),
    ).toMatchObject({
      lastError: expect.stringMatching(/aborted/),
      lastSuccessAt: undefined,
    });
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
    expect(
      (await service.getSummary(7)).sources.find(s => s.id === 'scaffolder'),
    ).toMatchObject({
      lastError: expect.stringMatching(/aborted/),
      lastSuccessAt: undefined,
    });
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

    expect(
      (await service.getSummary(7)).sources.find(s => s.id === 'scaffolder'),
    ).toMatchObject({
      lastError: expect.stringMatching(/aborted/),
      lastSuccessAt: undefined,
    });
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

    const series = await service.getSeries('requests', 3);
    expect(series.points.map(point => point.reading)).toEqual([
      { status: 'no-data', reason: 'not collected' },
      { status: 'no-data', reason: 'not collected' },
      { status: 'no-data', reason: 'not collected' },
    ]);
    expect(
      (await service.getSummary(3)).sources.find(s => s.id === 'prometheus'),
    ).toMatchObject({ lastError: expect.stringMatching(/aborted/) });
  });

  it('ends a collection whose catalog call never answers once its signal aborts, and stores nothing', async () => {
    const store = await createStore();
    const controller = new AbortController();
    const catalog = Object.assign(catalogServiceMock({ entities: [] }), {
      getEntities: () => new Promise<never>(() => {}),
    }) as CatalogService;
    const service = serviceWith(store, {
      runCollector: new ScaffolderRunCollector({
        auth: mockServices.auth(),
        discovery: mockServices.discovery(),
        catalog,
        logger: mockServices.logger.mock(),
        timeZone: 'UTC',
        excludedUsers: [],
        excludedGroups: ['group:default/platform-team'],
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
    expect(
      (await service.getSummary(7)).sources.find(s => s.id === 'scaffolder'),
    ).toMatchObject({
      lastError: expect.stringMatching(/aborted/),
      lastSuccessAt: undefined,
    });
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

    it('keeps the newer completed run and the newer success when the older collection resumes after its signal aborted', async () => {
      const { store, newer } = await overtaken({ abortOlder: true });

      expect(await newer.getTimeSaved(7)).toMatchObject({
        total: { status: 'ok', value: 45 },
        runs: [
          expect.objectContaining({ taskId: 'task-1', status: 'completed' }),
        ],
      });
      expect((await store.getSourceStatuses()).get('scaffolder')).toEqual({
        lastRunAt: NEWER.toISOString(),
        lastSuccessAt: NEWER.toISOString(),
        coverage: [{ from: '2026-09-17', through: NEWER.toISOString() }],
      });
    });

    it('keeps the newer completed run and the newer success when the older collection finishes without an abort', async () => {
      const { store, newer } = await overtaken({ abortOlder: false });

      expect(await newer.getTimeSaved(7)).toMatchObject({
        total: { status: 'ok', value: 45 },
        runs: [
          expect.objectContaining({ taskId: 'task-1', status: 'completed' }),
        ],
      });
      expect((await store.getSourceStatuses()).get('scaffolder')).toEqual({
        lastRunAt: NEWER.toISOString(),
        lastSuccessAt: NEWER.toISOString(),
        coverage: [{ from: '2026-09-17', through: NEWER.toISOString() }],
      });
    });
  });

  it('does not cover a day that the previous collection read before the day ended, with a one-day backfill', async () => {
    const { service, setRuns, setClock } = await harness({
      config: config({ backfillDays: 1 }),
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

    const series = await service.getSeries('template-runs', 2);

    expect(series.points).toEqual([
      {
        day: '2026-12-14',
        reading: { status: 'no-data', reason: 'not collected' },
      },
      { day: '2026-12-15', reading: { status: 'ok', value: 1 } },
    ]);
  });

  it('covers a day that the next collection read in full, with a two-day backfill', async () => {
    const { service, setRuns, setClock } = await harness({
      config: config({ backfillDays: 2 }),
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

    const series = await service.getSeries('template-runs', 2);

    expect(series.points).toEqual([
      { day: '2026-12-14', reading: { status: 'ok', value: 1 } },
      { day: '2026-12-15', reading: { status: 'ok', value: 1 } },
    ]);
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

    expect((await service.getSeries('template-runs', 2)).points).toEqual([
      {
        day: '2026-12-15',
        reading: { status: 'no-data', reason: 'not collected' },
      },
      {
        day: '2026-12-16',
        reading: { status: 'no-data', reason: 'not collected' },
      },
    ]);

    failing = false;
    await service.collect();

    expect((await service.getSeries('template-runs', 2)).points).toEqual([
      { day: '2026-12-15', reading: { status: 'ok', value: 1 } },
      { day: '2026-12-16', reading: { status: 'ok', value: 0 } },
    ]);
  });

  it('counts only the covered days in a period and reads the days before the coverage as not collected', async () => {
    const { service, setRuns } = await harness({
      config: config({ backfillDays: 3 }),
    });
    setRuns([completedRun()]);
    await service.collect();

    const summary = await service.getSummary(7);
    const series = await service.getSeries('time-saved', 7);

    expect(summary.measures.find(m => m.id === 'time-saved')).toMatchObject({
      reading: { status: 'ok', value: 45 },
      daysWithData: 3,
      daysInPeriod: 7,
    });
    expect(series.points).toEqual([
      ...['2026-12-09', '2026-12-10', '2026-12-11', '2026-12-12'].map(day => ({
        day,
        reading: { status: 'no-data', reason: 'not collected' },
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

    const summary = await service.getSummary(7);
    const detail = await service.getTimeSaved(7);
    const series = await service.getSeries('time-saved', 3);

    expect(summary.measures.find(m => m.id === 'time-saved')).toMatchObject({
      reading: { status: 'no-data', reason: NO_ESTIMATE_REASON },
      // Six of the seven days had no run, so they are real zeros; only 12-14 lacks an estimate.
      daysWithData: 6,
    });
    expect(detail.total).toEqual({
      status: 'no-data',
      reason: NO_ESTIMATE_REASON,
    });
    expect(series.points).toEqual([
      { day: '2026-12-13', reading: { status: 'ok', value: 0 } },
      {
        day: '2026-12-14',
        reading: { status: 'no-data', reason: NO_ESTIMATE_REASON },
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

    const summary = await service.getSummary(7);
    const series = await service.getSeries('time-saved', 1);

    expect(summary.measures.find(m => m.id === 'time-saved')?.reading).toEqual({
      status: 'ok',
      value: 0,
    });
    expect(series.points).toEqual([
      { day: '2026-12-15', reading: { status: 'ok', value: 0 } },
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

    const summary = await service.getSummary(7);

    expect(
      summary.measures.find(m => m.id === 'run-duration')?.reading,
    ).toEqual({
      status: 'no-data',
      reason: 'no completed runs in the period',
    });
  });

  it('counts a built-in measure as days with data only where its daily reading is ok', async () => {
    const { service, setRuns } = await harness();
    setRuns([completedRun()]);
    await service.collect();

    const summary = await service.getSummary(2);
    const series = await service.getSeries('run-duration', 2);

    expect(summary.measures.find(m => m.id === 'run-duration')).toMatchObject({
      reading: { status: 'ok', value: 30 },
      daysWithData: 1,
      daysInPeriod: 2,
    });
    expect(series.points).toEqual([
      { day: '2026-12-14', reading: { status: 'ok', value: 30 } },
      {
        day: '2026-12-15',
        reading: { status: 'no-data', reason: 'no completed runs that day' },
      },
    ]);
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

    const detail = await service.getTimeSaved(7);

    expect(detail.excludedGroups).toEqual(['group:default/platform-team']);
    expect(detail.total).toEqual({ status: 'ok', value: 95 });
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
    const detail = await service.getTimeSaved(3);

    expect(detail.total).toEqual({ status: 'ok', value: 45 });
    expect(detail.templates).toEqual([
      expect.objectContaining({ runs: 1, countedRuns: 1, hours: 45 }),
    ]);
    expect(detail.runs.map(run => run.taskId)).toEqual(['covered-13']);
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
    const summary = await service.getSummary(7);
    expect(summary.sources).toEqual([
      {
        id: 'scaffolder',
        configured: true,
        lastRunAt: FIRST_DAY.toISOString(),
        lastSuccessAt: FIRST_DAY.toISOString(),
        lastError: undefined,
        coveredFrom: '2026-09-17',
      },
      {
        id: 'prometheus',
        configured: true,
        lastRunAt: FIRST_DAY.toISOString(),
        lastSuccessAt: FIRST_DAY.toISOString(),
        lastError: undefined,
        coveredFrom: undefined,
      },
      {
        id: 'loki',
        configured: true,
        lastRunAt: FIRST_DAY.toISOString(),
        lastSuccessAt: FIRST_DAY.toISOString(),
        lastError: undefined,
        coveredFrom: undefined,
      },
    ]);
  });

  it('starts a collection through the injected trigger', async () => {
    const { service, trigger } = await harness();

    await service.triggerCollection();

    expect(trigger).toHaveBeenCalledTimes(1);
  });
});
