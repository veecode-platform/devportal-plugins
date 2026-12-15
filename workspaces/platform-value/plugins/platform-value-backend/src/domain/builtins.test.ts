import {
  BUILTIN_MEASURE_IDS,
  RunCounting,
} from '@veecode-platform/backstage-plugin-platform-value-common';
import { CollectedRun, UNKNOWN_CREATOR } from '../collectors/types';
import { BUILTINS, isEligible } from './builtins';

const COUNTED_2H: RunCounting = { counted: true, estimateHours: 2 };
const NO_ESTIMATE: RunCounting = { counted: false, reason: 'no-estimate' };

function run(patch: Partial<CollectedRun> = {}): CollectedRun {
  return {
    taskId: 'task',
    templateRef: 'template:default/onboarding',
    createdBy: 'user:default/ana',
    status: 'completed',
    createdAt: '2026-12-10T10:00:00Z',
    day: '2026-12-10',
    durationMinutes: 10,
    counting: COUNTED_2H,
    ...patch,
  };
}

const failed = run({
  status: 'failed',
  counting: { counted: false, reason: 'not-completed' },
});
const excluded = run({
  createdBy: 'user:default/platform-admin',
  counting: { counted: false, reason: 'excluded-user' },
});

describe('isEligible', () => {
  it('admits a completed run that is not excluded, and nothing else', () => {
    expect(isEligible(run())).toBe(true);
    expect(isEligible(run({ counting: NO_ESTIMATE }))).toBe(true);
    expect(isEligible(failed)).toBe(false);
    expect(isEligible(excluded)).toBe(false);
  });
});

describe('BUILTINS definitions', () => {
  it('names each measure by its own key, with the category, kind, unit and aggregation the page relies on', () => {
    expect(
      BUILTIN_MEASURE_IDS.map(id => {
        const { definition } = BUILTINS[id];
        return [
          definition.id,
          definition.origin,
          definition.category,
          definition.kind,
          definition.unit,
          definition.aggregation,
        ];
      }),
    ).toEqual([
      ['time-saved', 'builtin', 'time-saved', 'estimated', 'hours', 'sum'],
      ['template-runs', 'builtin', 'queue-avoided', 'measured', 'count', 'sum'],
      [
        'run-duration',
        'builtin',
        'queue-avoided',
        'measured',
        'minutes',
        'median',
      ],
      [
        'runs-without-estimate',
        'builtin',
        'time-saved',
        'measured',
        'count',
        'sum',
      ],
      [
        'template-users',
        'builtin',
        'queue-avoided',
        'measured',
        'people',
        'distinct',
      ],
    ]);
  });
});

describe('time-saved', () => {
  const read = (runs: CollectedRun[]) => BUILTINS['time-saved'].read(runs);

  it('sums the estimates of counted runs, leaving out failed and excluded runs', () => {
    expect(
      read([
        run({ counting: { counted: true, estimateHours: 2 } }),
        run({ counting: { counted: true, estimateHours: 3 } }),
        failed,
        excluded,
      ]),
    ).toEqual({ status: 'ok', value: 5 });
  });

  it('reads no-estimate when every eligible run lacks an estimate', () => {
    expect(read([run({ counting: NO_ESTIMATE }), failed])).toEqual({
      status: 'no-data',
      reason: 'no-estimate',
    });
  });

  it('reads zero hours, not no data, when no run is eligible', () => {
    expect(read([failed, excluded])).toEqual({ status: 'ok', value: 0 });
    expect(read([])).toEqual({ status: 'ok', value: 0 });
  });
});

describe('template-runs', () => {
  it('counts eligible runs, including those with no estimate', () => {
    expect(
      BUILTINS['template-runs'].read([
        run(),
        run({ counting: NO_ESTIMATE }),
        failed,
        excluded,
      ]),
    ).toEqual({ status: 'ok', value: 2 });
  });
});

describe('run-duration', () => {
  it('is the median of the durations of eligible runs', () => {
    expect(
      BUILTINS['run-duration'].read([
        run({ durationMinutes: 4 }),
        run({ durationMinutes: 10 }),
        run({ durationMinutes: 30 }),
        run({
          durationMinutes: 100,
          status: 'failed',
          counting: { counted: false, reason: 'not-completed' },
        }),
      ]),
    ).toEqual({ status: 'ok', value: 10 });
  });

  it('reads no-runs when no eligible run has a duration', () => {
    expect(
      BUILTINS['run-duration'].read([
        run({ durationMinutes: undefined }),
        failed,
      ]),
    ).toEqual({ status: 'no-data', reason: 'no-runs' });
  });
});

describe('runs-without-estimate', () => {
  it('counts eligible runs with no estimate out of all eligible runs', () => {
    expect(
      BUILTINS['runs-without-estimate'].read([
        run({ counting: NO_ESTIMATE }),
        run({ counting: NO_ESTIMATE }),
        run(),
        failed,
        excluded,
      ]),
    ).toEqual({ status: 'ok', value: 2, outOf: 3 });
  });
});

describe('template-users', () => {
  it('counts each person once, regardless of letter case, and leaves out excluded runs', () => {
    expect(
      BUILTINS['template-users'].read([
        run({ createdBy: 'user:default/Ana' }),
        run({ createdBy: 'user:default/ana' }),
        run({ createdBy: 'user:default/bo' }),
        excluded,
        failed,
      ]),
    ).toEqual({ status: 'ok', value: 2 });
  });

  it('does not count runs without a known creator as a person', () => {
    expect(
      BUILTINS['template-users'].read([
        run({ createdBy: UNKNOWN_CREATOR }),
        run({ createdBy: UNKNOWN_CREATOR }),
        run({ createdBy: 'user:default/ana' }),
      ]),
    ).toEqual({ status: 'ok', value: 1 });
  });
});
