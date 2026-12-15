import { aggregateReadings, median } from './aggregate';
import { countRun } from './counting';
import { parseEstimateHours } from './estimate';
import { dayInZone, daysOf, endOfDay, periodEnding } from './time';

describe('dayInZone', () => {
  it('assigns a run to the local day, not the UTC day', () => {
    expect(dayInZone('2026-12-15T01:30:00Z', 'America/Sao_Paulo')).toBe(
      '2026-12-14',
    );
    expect(dayInZone('2026-12-15T01:30:00Z', 'UTC')).toBe('2026-12-15');
  });
});

describe('periodEnding and daysOf', () => {
  it('covers the given number of days ending on the last day', () => {
    const period = periodEnding('2026-12-14', 7);
    expect(period).toEqual({ from: '2026-12-08', to: '2026-12-14' });
    expect(daysOf(period)).toEqual([
      '2026-12-08',
      '2026-12-09',
      '2026-12-10',
      '2026-12-11',
      '2026-12-12',
      '2026-12-13',
      '2026-12-14',
    ]);
  });
});

describe('endOfDay', () => {
  it('returns the last instant of the local day', () => {
    expect(endOfDay('2026-12-14', 'America/Sao_Paulo').toISOString()).toBe(
      '2026-12-15T02:59:59.999Z',
    );
  });
});

describe('parseEstimateHours', () => {
  it('reads ISO 8601 durations as hours', () => {
    expect(parseEstimateHours('PT45H')).toBe(45);
    expect(parseEstimateHours('P1DT2H')).toBe(26);
    expect(parseEstimateHours('PT90M')).toBe(1.5);
  });

  it('rejects values that are not a positive duration', () => {
    expect(parseEstimateHours(undefined)).toBeUndefined();
    expect(parseEstimateHours('45h')).toBeUndefined();
    expect(parseEstimateHours('PT0H')).toBeUndefined();
    expect(parseEstimateHours('')).toBeUndefined();
  });
});

describe('countRun', () => {
  const excluded = new Set(['user:default/platform-admin']);

  it('counts a completed run by someone outside the excluded set', () => {
    expect(
      countRun(
        { status: 'completed', createdBy: 'user:default/ana' },
        45,
        excluded,
      ),
    ).toEqual({ counted: true, estimateHours: 45 });
  });

  it('does not count a run that failed or is still running', () => {
    for (const status of ['failed', 'processing', 'open', 'cancelled']) {
      expect(
        countRun({ status, createdBy: 'user:default/ana' }, 45, excluded),
      ).toEqual({ counted: false, reason: 'not-completed' });
    }
  });

  it('does not count a run by an excluded user', () => {
    expect(
      countRun(
        { status: 'completed', createdBy: 'user:default/platform-admin' },
        45,
        excluded,
      ),
    ).toEqual({ counted: false, reason: 'excluded-user' });
  });

  it('does not count a run of a template without an estimate', () => {
    expect(
      countRun(
        { status: 'completed', createdBy: 'user:default/ana' },
        undefined,
        excluded,
      ),
    ).toEqual({ counted: false, reason: 'no-estimate' });
  });
});

describe('aggregateReadings', () => {
  const ok = (value: number) => ({ status: 'ok' as const, value });
  const none = { status: 'no-data' as const, reason: 'source not configured' };
  const failed = { status: 'error' as const, message: 'timeout' };

  it('sums, averages, takes the max or the last value of the days with data', () => {
    const readings = [ok(1), none, ok(3), ok(2)];
    expect(aggregateReadings(readings, 'sum')).toEqual({
      reading: ok(6),
      daysWithData: 3,
    });
    expect(aggregateReadings(readings, 'avg').reading).toEqual(ok(2));
    expect(aggregateReadings(readings, 'max').reading).toEqual(ok(3));
    expect(aggregateReadings(readings, 'last').reading).toEqual(ok(2));
    expect(aggregateReadings(readings, 'median').reading).toEqual(ok(2));
  });

  it('never turns a period without data into zero', () => {
    expect(aggregateReadings([none, none], 'sum')).toEqual({
      reading: none,
      daysWithData: 0,
    });
    expect(aggregateReadings([], 'sum').reading.status).toBe('no-data');
  });

  it('reports the error when no day has data and a day failed', () => {
    expect(aggregateReadings([none, failed], 'sum').reading).toEqual(failed);
  });
});

describe('median', () => {
  it('returns the middle value, or the mean of the two middle values', () => {
    expect(median([5, 1, 3])).toBe(3);
    expect(median([4, 1, 3, 2])).toBe(2.5);
    expect(median([])).toBeUndefined();
  });
});
