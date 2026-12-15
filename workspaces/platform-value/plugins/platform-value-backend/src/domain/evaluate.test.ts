import {
  Bucket,
  ConfiguredMeasureDefinition,
  MeasureReading,
  Period,
  RunCounting,
  SourceId,
} from '@veecode-platform/backstage-plugin-platform-value-common';
import { CollectedRun } from '../collectors/types';
import { BUILTINS } from './builtins';
import {
  compare,
  evaluate,
  evaluateBucket,
  EvaluationData,
  templateRows,
} from './evaluate';
import { daysOf, periodEnding } from './time';
import { bucketWindows } from './windows';

const TODAY = '2026-12-15';
const ONBOARDING = 'template:default/onboarding';
const ACCESS = 'template:default/access';
const LEGACY = 'template:default/legacy';

const PERIOD: Period = periodEnding('2026-12-14', 14);
const DEC_DAYS = daysOf(PERIOD);
const FULL = DEC_DAYS;
const MAIN_UNCOVERED = ['2026-12-03', '2026-12-09'];
const MAIN_COVERED = DEC_DAYS.filter(day => !MAIN_UNCOVERED.includes(day));

const counted = (estimateHours: number): RunCounting => ({
  counted: true,
  estimateHours,
});
const NO_ESTIMATE: RunCounting = { counted: false, reason: 'no-estimate' };
const NOT_COMPLETED: RunCounting = { counted: false, reason: 'not-completed' };
const EXCLUDED: RunCounting = { counted: false, reason: 'excluded-user' };

function run(day: string, patch: Partial<CollectedRun> = {}): CollectedRun {
  return {
    taskId: 'task',
    templateRef: ONBOARDING,
    createdBy: 'user:default/ana',
    status: 'completed',
    createdAt: `${day}T12:00:00Z`,
    day,
    durationMinutes: 30,
    counting: counted(2),
    ...patch,
  };
}

const MAIN_RUNS: CollectedRun[] = [
  run('2026-12-01', {
    templateTitle: 'Onboarding',
    durationMinutes: 10,
    counting: counted(2),
    estimateHours: 2,
    estimateSource: 'catalog',
  }),
  run('2026-12-02', {
    createdBy: 'user:default/bo',
    durationMinutes: 20,
    counting: counted(3),
    estimateHours: 3,
    estimateSource: 'catalog',
  }),
  run('2026-12-02', { status: 'failed', counting: NOT_COMPLETED }),
  run('2026-12-03', { counting: counted(100), estimateHours: 100 }),
  run('2026-12-04', {
    templateRef: ACCESS,
    durationMinutes: 30,
    counting: NO_ESTIMATE,
  }),
  run('2026-12-05', {
    createdBy: 'user:default/platform-admin',
    counting: EXCLUDED,
  }),
  run('2026-12-06', {
    templateRef: LEGACY,
    status: 'failed',
    counting: NOT_COMPLETED,
  }),
  run('2026-12-08', {
    templateRef: ACCESS,
    createdBy: 'user:default/Ana',
    durationMinutes: 40,
    templateTitle: 'Access request',
    counting: counted(1.5),
    estimateHours: 1.5,
    estimateSource: 'manual',
  }),
  run('2026-12-10', {
    createdBy: 'user:default/cy',
    durationMinutes: 50,
    counting: counted(4),
    estimateHours: 4,
    estimateSource: 'catalog',
  }),
  run('2026-12-11', {
    templateRef: LEGACY,
    createdBy: 'user:default/platform-admin',
    counting: EXCLUDED,
  }),
  run('2026-12-13', {
    templateRef: ACCESS,
    createdBy: 'user:default/bo',
    durationMinutes: 60,
    counting: NO_ESTIMATE,
  }),
  run('2026-12-14', {
    durationMinutes: 70,
    counting: counted(2),
    estimateHours: 2,
    estimateSource: 'catalog',
  }),
];

const QUEUE: ConfiguredMeasureDefinition = {
  origin: 'configured',
  id: 'queue-depth',
  title: 'Queue depth',
  source: 'prometheus',
  category: 'queue-avoided',
  kind: 'measured',
  unit: 'count',
  aggregation: 'sum',
};

function dataOf(
  runs: CollectedRun[],
  covered: readonly string[],
  readings: Record<string, Record<string, MeasureReading>> = {},
  configured: readonly SourceId[] = [],
): EvaluationData {
  return {
    covered: new Set(covered),
    runs,
    readings: new Map(
      Object.entries(readings).map(([id, days]) => [
        id,
        new Map(Object.entries(days)),
      ]),
    ),
    isConfigured: source => configured.includes(source),
  };
}

function okValues(readings: MeasureReading[]): number[] {
  return readings.flatMap(reading =>
    reading.status === 'ok' ? [reading.value] : [],
  );
}

function okValue(reading: MeasureReading): number {
  if (reading.status !== 'ok') {
    throw new Error(`expected an ok reading, got ${reading.status}`);
  }
  return reading.value;
}

function sum(values: number[]): number {
  return values.reduce((total, value) => total + value, 0);
}

const WEEK = { today: TODAY, granularity: 'week' as const };

function weeklyBuckets(
  measureId: keyof typeof BUILTINS,
  data: EvaluationData,
): Bucket[] {
  return bucketWindows(PERIOD, 'week').map(window =>
    evaluateBucket(BUILTINS[measureId].definition, window, data, WEEK),
  );
}

describe('evaluate: built-in measures over a period', () => {
  it('counts only runs on covered days, so a run on an uncovered day never adds to a value', () => {
    const data = dataOf(MAIN_RUNS, MAIN_COVERED);
    const read = (id: keyof typeof BUILTINS) =>
      evaluate(BUILTINS[id].definition, PERIOD, data);

    expect(read('time-saved')).toEqual({
      reading: { status: 'ok', value: 12.5 },
      collectedDays: 12,
      days: 14,
    });
    expect(read('template-runs').reading).toEqual({ status: 'ok', value: 7 });
    expect(read('runs-without-estimate').reading).toEqual({
      status: 'ok',
      value: 2,
      outOf: 7,
    });
    expect(read('template-users').reading).toEqual({ status: 'ok', value: 3 });
    expect(read('run-duration').reading).toEqual({ status: 'ok', value: 40 });
  });

  it('adds up the buckets of each sum measure to the period, with days not covered', () => {
    const data = dataOf(MAIN_RUNS, MAIN_COVERED);
    const periodTotals: [keyof typeof BUILTINS, number][] = [
      ['template-runs', 7],
      ['time-saved', 12.5],
      ['runs-without-estimate', 2],
    ];

    for (const [id, total] of periodTotals) {
      const bucketReadings = weeklyBuckets(id, data).map(
        bucket => bucket.reading,
      );
      expect(sum(okValues(bucketReadings))).toBe(total);
    }
  });

  it('counts a person once over the period, and no bucket exceeds the period count', () => {
    const data = dataOf(MAIN_RUNS, MAIN_COVERED);

    expect(
      evaluate(BUILTINS['template-users'].definition, PERIOD, data).reading,
    ).toEqual({ status: 'ok', value: 3 });
    expect(
      weeklyBuckets('template-users', data).map(bucket => bucket.reading),
    ).toEqual([
      { status: 'ok', value: 2 },
      { status: 'ok', value: 3 },
      { status: 'ok', value: 1 },
    ]);
  });

  it('reads a day that no collection covered as not collected, never as ok', () => {
    const data = dataOf(
      MAIN_RUNS,
      FULL.filter(day => day < '2026-12-07' || day > '2026-12-13'),
    );
    const [, dark] = weeklyBuckets('template-runs', data);

    expect(dark).toMatchObject({
      reading: { status: 'no-data', reason: 'not-collected' },
      collectedDays: 0,
      days: 7,
      state: 'not-collected',
    });
  });
});

describe('evaluateBucket', () => {
  it('is complete only for a whole week that is read in full and does not hold today', () => {
    const data = dataOf(MAIN_RUNS, FULL);
    const [, middle] = weeklyBuckets('template-runs', data);

    expect(middle).toMatchObject({
      from: '2026-12-07',
      to: '2026-12-13',
      clipped: false,
      inProgress: false,
      state: 'complete',
    });
  });

  it('is partial when the period edge cuts the week, even with every day read', () => {
    const data = dataOf(MAIN_RUNS, FULL);
    const [first] = weeklyBuckets('template-runs', data);

    expect(first).toMatchObject({
      from: '2026-12-01',
      to: '2026-12-06',
      clipped: true,
      state: 'partial',
    });
  });

  it('is partial for a whole week that misses one of its days', () => {
    const data = dataOf(
      MAIN_RUNS,
      FULL.filter(day => day !== '2026-12-10'),
    );
    const [, middle] = weeklyBuckets('template-runs', data);

    expect(middle).toMatchObject({
      from: '2026-12-07',
      to: '2026-12-13',
      clipped: false,
      inProgress: false,
      collectedDays: 6,
      days: 7,
      state: 'partial',
    });
  });

  it('is partial for a day bucket that holds today', () => {
    const data = dataOf(MAIN_RUNS, [TODAY]);
    const bucket = evaluateBucket(
      BUILTINS['template-runs'].definition,
      { from: TODAY, to: TODAY },
      data,
      { today: TODAY, granularity: 'day' },
    );

    expect(bucket).toMatchObject({ inProgress: true, state: 'partial' });
  });
});

describe('compare', () => {
  const COMPARE_RUNS: CollectedRun[] = [
    run('2026-12-02'),
    run('2026-12-08'),
    run('2026-12-09'),
    run('2026-12-10'),
    run('2026-12-14'),
  ];
  const WEEK_PERIOD = periodEnding('2026-12-14', 7);

  it('compares the period without today with the same number of days before it', () => {
    expect(
      compare(
        BUILTINS['template-runs'].definition,
        WEEK_PERIOD,
        TODAY,
        dataOf(COMPARE_RUNS, FULL),
      ),
    ).toEqual({
      status: 'ok',
      current: { from: '2026-12-08', to: '2026-12-14' },
      previous: { from: '2026-12-01', to: '2026-12-07' },
      currentValue: 4,
      previousValue: 1,
      delta: 3,
      ratio: 3,
    });
  });

  it('gives no ratio when the previous value is zero', () => {
    const result = compare(
      BUILTINS['template-runs'].definition,
      WEEK_PERIOD,
      TODAY,
      dataOf(
        COMPARE_RUNS.filter(item => item.day !== '2026-12-02'),
        FULL,
      ),
    );

    expect(result).toEqual({
      status: 'ok',
      current: { from: '2026-12-08', to: '2026-12-14' },
      previous: { from: '2026-12-01', to: '2026-12-07' },
      currentValue: 4,
      previousValue: 0,
      delta: 4,
    });
    expect(result).not.toHaveProperty('ratio');
  });

  it('says current-incomplete when a day of the current window was not collected', () => {
    expect(
      compare(
        BUILTINS['template-runs'].definition,
        WEEK_PERIOD,
        TODAY,
        dataOf(
          COMPARE_RUNS,
          FULL.filter(day => day !== '2026-12-09'),
        ),
      ),
    ).toMatchObject({ status: 'unavailable', reason: 'current-incomplete' });
  });

  it('says previous-incomplete when a day of the previous window was not collected', () => {
    expect(
      compare(
        BUILTINS['template-runs'].definition,
        WEEK_PERIOD,
        TODAY,
        dataOf(
          COMPARE_RUNS,
          FULL.filter(day => day !== '2026-12-03'),
        ),
      ),
    ).toMatchObject({ status: 'unavailable', reason: 'previous-incomplete' });
  });

  it('reports current-incomplete first when both windows have gaps', () => {
    expect(
      compare(
        BUILTINS['template-runs'].definition,
        WEEK_PERIOD,
        TODAY,
        dataOf(
          COMPARE_RUNS,
          FULL.filter(day => day !== '2026-12-03' && day !== '2026-12-09'),
        ),
      ),
    ).toMatchObject({ status: 'unavailable', reason: 'current-incomplete' });
  });

  it('says no-value when one of the two readings is not ok', () => {
    const noEstimateNow: CollectedRun[] = [
      run('2026-12-02'),
      run('2026-12-08', { counting: NO_ESTIMATE }),
      run('2026-12-10', { counting: NO_ESTIMATE }),
    ];

    expect(
      compare(
        BUILTINS['time-saved'].definition,
        WEEK_PERIOD,
        TODAY,
        dataOf(noEstimateNow, FULL),
      ),
    ).toMatchObject({ status: 'unavailable', reason: 'no-value' });
  });

  it('for a period that is only today, reports current-incomplete against the day before', () => {
    expect(
      compare(
        BUILTINS['template-runs'].definition,
        periodEnding(TODAY, 1),
        TODAY,
        dataOf(COMPARE_RUNS, FULL),
      ),
    ).toEqual({
      status: 'unavailable',
      reason: 'current-incomplete',
      current: { from: TODAY, to: TODAY },
      previous: { from: '2026-12-14', to: '2026-12-14' },
    });
  });
});

describe('configured measures', () => {
  it('reads an unconfigured source as source-not-configured, with no day read', () => {
    expect(
      evaluate(
        QUEUE,
        { from: '2026-12-01', to: '2026-12-03' },
        dataOf([], [], {}, []),
      ),
    ).toEqual({
      reading: { status: 'no-data', reason: 'source-not-configured' },
      collectedDays: 0,
      days: 3,
    });
  });

  it('counts an empty answer as a day read, and an error or a missing day as not read', () => {
    const data = dataOf(
      [],
      [],
      {
        'queue-depth': {
          '2026-12-01': { status: 'ok', value: 2 },
          '2026-12-02': { status: 'no-data', reason: 'empty-result' },
          '2026-12-03': { status: 'error', message: 'timeout' },
        },
      },
      ['prometheus'],
    );

    expect(
      evaluate(QUEUE, { from: '2026-12-01', to: '2026-12-04' }, data),
    ).toEqual({
      reading: { status: 'ok', value: 2 },
      collectedDays: 2,
      days: 4,
    });
  });

  it('reads a configured bucket with no stored day, or only errors, as not collected, never ok', () => {
    const data = dataOf(
      [],
      [],
      {
        'queue-depth': {
          '2026-12-02': { status: 'error', message: 'timeout' },
        },
      },
      ['prometheus'],
    );
    const context = { today: TODAY, granularity: 'day' as const };

    expect(
      evaluateBucket(
        QUEUE,
        { from: '2026-12-01', to: '2026-12-01' },
        data,
        context,
      ),
    ).toMatchObject({
      reading: { status: 'no-data', reason: 'not-collected' },
      collectedDays: 0,
      state: 'not-collected',
    });
    expect(
      evaluateBucket(
        QUEUE,
        { from: '2026-12-02', to: '2026-12-02' },
        data,
        context,
      ),
    ).toMatchObject({
      reading: { status: 'error', message: 'timeout' },
      collectedDays: 0,
      state: 'not-collected',
    });
  });

  it('refuses distinct, which only built-in measures may use', () => {
    expect(() =>
      evaluate(
        { ...QUEUE, aggregation: 'distinct' },
        { from: '2026-12-01', to: '2026-12-02' },
        dataOf([], [], {}, ['prometheus']),
      ),
    ).toThrow(/distinct/);
  });
});

describe('templateRows', () => {
  const data = dataOf(MAIN_RUNS, MAIN_COVERED);
  const rows = () => templateRows(PERIOD, data);
  const periodOf = (id: keyof typeof BUILTINS) =>
    okValue(evaluate(BUILTINS[id].definition, PERIOD, data).reading);

  it('lists each template with an eligible run, sorted by reference', () => {
    expect(rows().map(row => row.templateRef)).toEqual([ACCESS, ONBOARDING]);
  });

  it('gives each template the built-in values over its runs, which add up to the period', () => {
    const found = rows();

    expect(found.map(row => row.values['template-runs'])).toEqual([
      { status: 'ok', value: 3 },
      { status: 'ok', value: 4 },
    ]);
    expect(found.map(row => row.values['time-saved'])).toEqual([
      { status: 'ok', value: 1.5 },
      { status: 'ok', value: 11 },
    ]);
    expect(sum(found.map(row => okValue(row.values['template-runs'])))).toBe(
      periodOf('template-runs'),
    );
    expect(sum(found.map(row => okValue(row.values['time-saved'])))).toBe(
      periodOf('time-saved'),
    );
  });

  it('leaves out a template whose runs are only failed or excluded', () => {
    expect(rows().map(row => row.templateRef)).not.toContain(LEGACY);
  });

  it('takes the title and the estimate from the newest run that carries them', () => {
    const [access, onboarding] = rows();

    expect(access).toMatchObject({
      templateRef: ACCESS,
      title: 'Access request',
      estimateHours: 1.5,
      estimateSource: 'manual',
    });
    expect(onboarding).toMatchObject({
      templateRef: ONBOARDING,
      title: 'Onboarding',
      estimateHours: 2,
      estimateSource: 'catalog',
    });
  });
});
