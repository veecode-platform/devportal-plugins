import { TestDatabases } from '@backstage/backend-test-utils';
import type { Knex } from 'knex';
import { NoDataReason } from '@veecode-platform/backstage-plugin-platform-value-common';
import { CollectedRun } from '../collectors/types';
import { DatabaseStore } from './DatabaseStore';

const databases = TestDatabases.create({ ids: ['SQLITE_3'] });

const period = { from: '2026-12-05', to: '2026-12-15' };

const NO_DATA_REASONS: NoDataReason[] = [
  'not-collected',
  'source-not-configured',
  'no-runs',
  'no-estimate',
  'empty-result',
];

async function createStoreWithDb(): Promise<{
  store: DatabaseStore;
  db: Knex;
}> {
  const client = await databases.init('SQLITE_3');
  const store = await DatabaseStore.create({
    database: { getClient: async () => client },
    timeZone: 'UTC',
  });
  return { store, db: client };
}

async function createStore(): Promise<DatabaseStore> {
  return (await createStoreWithDb()).store;
}

function run(overrides: Partial<CollectedRun> = {}): CollectedRun {
  return {
    taskId: 'task-1',
    day: '2026-12-10',
    templateRef: 'template:default/new-service',
    templateTitle: 'New service',
    createdBy: 'user:default/ana',
    status: 'completed',
    createdAt: '2026-12-10T10:00:00.000Z',
    completedAt: '2026-12-10T10:30:00.000Z',
    durationMinutes: 30,
    counting: { counted: true, estimateHours: 45 },
    estimateHours: 45,
    estimateSource: 'template annotation',
    ...overrides,
  };
}

describe('DatabaseStore', () => {
  it('overwrites a run with the same task id instead of adding a second row', async () => {
    const store = await createStore();

    await store.upsertRuns(
      [
        run({
          status: 'processing',
          counting: { counted: false, reason: 'not-completed' },
        }),
      ],
      '2026-12-10T11:00:00.000Z',
    );
    await store.upsertRuns([run()], '2026-12-11T09:00:00.000Z');

    const runs = await store.getRuns(period);
    expect(runs).toHaveLength(1);
    expect(runs[0]).toMatchObject({
      status: 'completed',
      counting: { counted: true, estimateHours: 45 },
    });
  });

  it('returns only the runs whose local day falls inside the period, oldest first', async () => {
    const store = await createStore();
    await store.upsertRuns(
      [
        run({
          taskId: 'late',
          day: '2026-12-20',
          createdAt: '2026-12-20T08:00:00.000Z',
        }),
        run({
          taskId: 'second',
          day: '2026-12-10',
          createdAt: '2026-12-10T12:00:00.000Z',
        }),
        run({
          taskId: 'first',
          day: '2026-12-10',
          createdAt: '2026-12-10T09:00:00.000Z',
        }),
        run({
          taskId: 'early',
          day: '2026-12-01',
          createdAt: '2026-12-01T08:00:00.000Z',
        }),
      ],
      '2026-12-15T00:00:00.000Z',
    );

    const runs = await store.getRuns(period);

    expect(runs.map(item => item.taskId)).toEqual(['first', 'second']);
  });

  it('round-trips the counting of counted and not counted runs', async () => {
    const store = await createStore();
    const excluded = run({
      taskId: 'by-admin',
      createdBy: 'user:default/platform-admin',
      counting: { counted: false, reason: 'excluded-user' },
      estimateSource: undefined,
    });
    await store.upsertRuns([run(), excluded], '2026-12-15T00:00:00.000Z');

    const runs = await store.getRuns(period);

    expect(runs.find(item => item.taskId === 'task-1')).toEqual(run());
    expect(runs.find(item => item.taskId === 'by-admin')?.counting).toEqual({
      counted: false,
      reason: 'excluded-user',
    });
  });

  it('keeps the run a newer collection stored when an older collection writes the same task', async () => {
    const store = await createStore();
    await store.upsertRuns([run()], '2026-12-11T09:00:00.000Z');

    await store.upsertRuns(
      [
        run({
          status: 'processing',
          completedAt: undefined,
          durationMinutes: undefined,
          counting: { counted: false, reason: 'not-completed' },
        }),
      ],
      '2026-12-10T11:00:00.000Z',
    );

    expect((await store.getRuns(period))[0]).toMatchObject({
      status: 'completed',
      counting: { counted: true, estimateHours: 45 },
    });
  });

  it('does not replace a finished run with a run still in progress, even when that one was collected later', async () => {
    const store = await createStore();
    await store.upsertRuns([run()], '2026-12-10T11:00:00.000Z');

    await store.upsertRuns(
      [
        run({
          status: 'processing',
          completedAt: undefined,
          durationMinutes: undefined,
          counting: { counted: false, reason: 'not-completed' },
        }),
      ],
      '2026-12-11T09:00:00.000Z',
    );

    expect((await store.getRuns(period))[0]).toMatchObject({
      status: 'completed',
      counting: { counted: true, estimateHours: 45 },
    });
  });

  it('keeps only the stale runs of a batch that an older collection writes, and stores the rest', async () => {
    const store = await createStore();
    await store.upsertRuns(
      [run({ taskId: 'stored-later' })],
      '2026-12-11T09:00:00.000Z',
    );

    await store.upsertRuns(
      [
        run({
          taskId: 'stored-later',
          status: 'processing',
          completedAt: undefined,
          durationMinutes: undefined,
          counting: { counted: false, reason: 'not-completed' },
        }),
        run({ taskId: 'new-task', day: '2026-12-10' }),
      ],
      '2026-12-10T11:00:00.000Z',
    );

    const runs = await store.getRuns(period);
    expect(runs.map(item => [item.taskId, item.status])).toEqual([
      ['new-task', 'completed'],
      ['stored-later', 'completed'],
    ]);
  });

  it('keeps the estimate of every run, counted or not, for the collector', async () => {
    const store = await createStore();
    await store.upsertRuns(
      [
        run(),
        run({
          taskId: 'pending',
          status: 'processing',
          completedAt: undefined,
          durationMinutes: undefined,
          counting: { counted: false, reason: 'not-completed' },
          estimateHours: 2,
          estimateSource: 'snapshot owner',
        }),
      ],
      '2026-12-15T00:00:00.000Z',
    );

    const known = await store.getKnownRuns(period);

    expect(known.get('task-1')).toEqual({
      status: 'completed',
      completedAt: '2026-12-10T10:30:00.000Z',
      estimateHours: 45,
      estimateSource: 'template annotation',
    });
    expect(known.get('pending')).toEqual({
      status: 'processing',
      completedAt: undefined,
      estimateHours: 2,
      estimateSource: 'snapshot owner',
    });
    expect(
      (await store.getRuns(period)).find(r => r.taskId === 'pending'),
    ).toMatchObject({
      estimateHours: 2,
      estimateSource: 'snapshot owner',
      counting: { counted: false, reason: 'not-completed' },
    });
  });

  it('keeps the reading a newer collection stored when an older collection writes its day', async () => {
    const store = await createStore();
    await store.upsertReadings(
      'prom-requests',
      [{ day: '2026-12-10', reading: { status: 'ok', value: 12.5 } }],
      '2026-12-13T00:00:00.000Z',
    );

    await store.upsertReadings(
      'prom-requests',
      [
        {
          day: '2026-12-10',
          reading: { status: 'error', message: 'timeout after 30s' },
        },
      ],
      '2026-12-12T00:00:00.000Z',
    );

    expect(await store.getReadings('prom-requests', period)).toEqual([
      { day: '2026-12-10', reading: { status: 'ok', value: 12.5 } },
    ]);
  });

  it('round-trips ok, no-data and error readings and keeps them per measure', async () => {
    const store = await createStore();

    await store.upsertReadings(
      'prom-requests',
      [
        { day: '2026-12-10', reading: { status: 'ok', value: 12.5 } },
        {
          day: '2026-12-11',
          reading: { status: 'no-data', reason: 'empty-result' },
        },
        {
          day: '2026-12-12',
          reading: { status: 'error', message: 'timeout after 30s' },
        },
      ],
      '2026-12-13T00:00:00.000Z',
    );
    await store.upsertReadings(
      'other-measure',
      [{ day: '2026-12-10', reading: { status: 'ok', value: 1 } }],
      '2026-12-13T00:00:00.000Z',
    );

    expect(await store.getReadings('prom-requests', period)).toEqual([
      { day: '2026-12-10', reading: { status: 'ok', value: 12.5 } },
      {
        day: '2026-12-11',
        reading: { status: 'no-data', reason: 'empty-result' },
      },
      {
        day: '2026-12-12',
        reading: { status: 'error', message: 'timeout after 30s' },
      },
    ]);
  });

  it.each(NO_DATA_REASONS)(
    'stores the no-data reason %s as its code and reads it back',
    async reason => {
      const { store, db } = await createStoreWithDb();
      await store.upsertReadings(
        'prom-requests',
        [{ day: '2026-12-10', reading: { status: 'no-data', reason } }],
        '2026-12-13T00:00:00.000Z',
      );

      const stored = await db('platform_value_daily_reading')
        .select('reason')
        .where({ measure_id: 'prom-requests', day: '2026-12-10' })
        .first();

      expect(stored).toEqual({ reason });
      expect(await store.getReadings('prom-requests', period)).toEqual([
        { day: '2026-12-10', reading: { status: 'no-data', reason } },
      ]);
    },
  );

  it.each([
    ['day not finished', 'not-collected'],
    ['source not configured', 'source-not-configured'],
    ['the query returned no series', 'empty-result'],
    ['the query returned NaN', 'empty-result'],
    ['the query returned 2 series; aggregate it to one', 'empty-result'],
    ['series is empty', 'not-collected'],
    [null, 'not-collected'],
  ])(
    'reads a row stored with the legacy reason %j as the code %s',
    async (legacyReason, reason) => {
      const { store, db } = await createStoreWithDb();
      await db('platform_value_daily_reading').insert({
        measure_id: 'prom-requests',
        day: '2026-12-10',
        status: 'no-data',
        value: null,
        reason: legacyReason,
        collected_at: '2026-12-13T00:00:00.000Z',
      });

      expect(await store.getReadings('prom-requests', period)).toEqual([
        { day: '2026-12-10', reading: { status: 'no-data', reason } },
      ]);
    },
  );

  it('keeps the last success when a later run fails, and clears the error after a success', async () => {
    const store = await createStore();
    expect((await store.getSourceStatuses()).get('scaffolder')).toBeUndefined();

    await store.recordSourceRun(
      'scaffolder',
      { ok: true, coveredFrom: '2026-09-17' },
      '2026-12-14T06:00:00.000Z',
    );
    await store.recordSourceRun(
      'scaffolder',
      { ok: false, error: 'catalog unreachable' },
      '2026-12-15T06:00:00.000Z',
    );

    expect((await store.getSourceStatuses()).get('scaffolder')).toEqual({
      lastRunAt: '2026-12-15T06:00:00.000Z',
      lastSuccessAt: '2026-12-14T06:00:00.000Z',
      lastError: 'catalog unreachable',
      coverage: [{ from: '2026-09-17', through: '2026-12-14T06:00:00.000Z' }],
    });

    await store.recordSourceRun(
      'scaffolder',
      { ok: true, coveredFrom: '2026-09-18' },
      '2026-12-16T06:00:00.000Z',
    );

    expect((await store.getSourceStatuses()).get('scaffolder')).toEqual({
      lastRunAt: '2026-12-16T06:00:00.000Z',
      lastSuccessAt: '2026-12-16T06:00:00.000Z',
      coverage: [{ from: '2026-09-17', through: '2026-12-16T06:00:00.000Z' }],
    });
  });

  it('keeps the last run and success when an older collection records its outcome later', async () => {
    const store = await createStore();

    await store.recordSourceRun(
      'scaffolder',
      { ok: true, coveredFrom: '2026-09-17' },
      '2026-12-15T06:00:00.000Z',
    );
    await store.recordSourceRun(
      'scaffolder',
      { ok: false, error: 'catalog unreachable' },
      '2026-12-14T06:00:00.000Z',
    );

    expect((await store.getSourceStatuses()).get('scaffolder')).toEqual({
      lastRunAt: '2026-12-15T06:00:00.000Z',
      lastSuccessAt: '2026-12-15T06:00:00.000Z',
      coverage: [{ from: '2026-09-17', through: '2026-12-15T06:00:00.000Z' }],
    });
  });

  it('does not move the coverage back for an older successful collection', async () => {
    const store = await createStore();

    await store.recordSourceRun(
      'scaffolder',
      { ok: true, coveredFrom: '2026-09-17' },
      '2026-12-15T06:00:00.000Z',
    );
    await store.recordSourceRun(
      'scaffolder',
      { ok: true, coveredFrom: '2026-09-10' },
      '2026-12-14T06:00:00.000Z',
    );

    expect((await store.getSourceStatuses()).get('scaffolder')).toEqual({
      lastRunAt: '2026-12-15T06:00:00.000Z',
      lastSuccessAt: '2026-12-15T06:00:00.000Z',
      coverage: [{ from: '2026-09-17', through: '2026-12-15T06:00:00.000Z' }],
    });
  });

  it('records a success that read no days without adding a coverage interval', async () => {
    const store = await createStore();

    await store.recordSourceRun(
      'loki',
      { ok: true },
      '2026-12-15T06:00:00.000Z',
    );

    expect((await store.getSourceStatuses()).get('loki')).toEqual({
      lastRunAt: '2026-12-15T06:00:00.000Z',
      lastSuccessAt: '2026-12-15T06:00:00.000Z',
      coverage: [],
    });
  });

  it('keeps one coverage interval after many successive collections', async () => {
    const store = await createStore();
    const day = new Date('2026-12-01T06:00:00.000Z');

    for (let index = 0; index < 30; index += 1) {
      const collected = new Date(day.getTime() + index * 86_400_000);
      const windowStart = new Date(collected.getTime() - 9 * 86_400_000);
      await store.recordSourceRun(
        'scaffolder',
        {
          ok: true,
          coveredFrom: windowStart.toISOString().slice(0, 10),
        },
        collected.toISOString(),
      );
    }

    expect(
      (await store.getSourceStatuses()).get('scaffolder')?.coverage,
    ).toEqual([{ from: '2026-11-22', through: '2026-12-30T06:00:00.000Z' }]);
  });

  it('keeps the days between two collections that do not touch as not covered', async () => {
    const store = await createStore();

    await store.recordSourceRun(
      'scaffolder',
      { ok: true, coveredFrom: '2026-12-10' },
      '2026-12-12T06:00:00.000Z',
    );
    await store.recordSourceRun(
      'scaffolder',
      { ok: true, coveredFrom: '2026-12-14' },
      '2026-12-14T06:00:00.000Z',
    );

    expect(
      (await store.getSourceStatuses()).get('scaffolder')?.coverage,
    ).toEqual([
      { from: '2026-12-10', through: '2026-12-12T06:00:00.000Z' },
      { from: '2026-12-14', through: '2026-12-14T06:00:00.000Z' },
    ]);
  });

  it('keeps only the latest collection when each collection reads just its own day', async () => {
    const store = await createStore();

    await store.recordSourceRun(
      'scaffolder',
      { ok: true, coveredFrom: '2026-12-14' },
      '2026-12-14T10:00:00.000Z',
    );
    await store.recordSourceRun(
      'scaffolder',
      { ok: true, coveredFrom: '2026-12-15' },
      '2026-12-15T10:00:00.000Z',
    );

    expect(
      (await store.getSourceStatuses()).get('scaffolder')?.coverage,
    ).toEqual([{ from: '2026-12-15', through: '2026-12-15T10:00:00.000Z' }]);
  });

  it('keeps the coverage of each source apart', async () => {
    const store = await createStore();

    await store.recordSourceRun(
      'prometheus',
      { ok: true, coveredFrom: '2026-09-18' },
      '2026-12-14T06:00:00.000Z',
    );
    await store.recordSourceRun(
      'prometheus',
      { ok: true, coveredFrom: '2026-09-10' },
      '2026-12-15T06:00:00.000Z',
    );

    expect((await store.getSourceStatuses()).get('prometheus')).toEqual({
      lastRunAt: '2026-12-15T06:00:00.000Z',
      lastSuccessAt: '2026-12-15T06:00:00.000Z',
      coverage: [{ from: '2026-09-10', through: '2026-12-15T06:00:00.000Z' }],
    });
    expect((await store.getSourceStatuses()).get('scaffolder')).toBeUndefined();
  });
});
