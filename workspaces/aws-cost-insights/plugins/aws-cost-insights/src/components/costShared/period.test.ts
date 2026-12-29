import { PeriodChoice, intervalsOf, monthPeriod, periodOf } from './period';

const TODAY = new Date('2026-12-03T12:00:00Z');

describe('periodOf', () => {
  it.each<[string, PeriodChoice, string, string]>([
    [
      'a month',
      { kind: 'month', month: '2026-11' },
      '2026-11-01',
      '2026-12-01',
    ],
    [
      'the open month, up to its end',
      { kind: 'month', month: '2026-12' },
      '2026-12-01',
      '2027-01-01',
    ],
    [
      'the last 30 days, without today',
      { kind: 'days', days: 30 },
      '2026-11-03',
      '2026-12-03',
    ],
    [
      'a custom period, with both of its days',
      { kind: 'custom', first: '2026-11-01', last: '2026-11-03' },
      '2026-11-01',
      '2026-11-04',
    ],
  ])('covers %s', (_, choice, from, to) => {
    expect(periodOf(choice, TODAY)).toEqual({ from, to });
  });

  it('ends a short month where the next one starts', () => {
    expect(monthPeriod('2027-02')).toEqual({
      from: '2027-02-01',
      to: '2027-03-01',
    });
  });
});

describe('intervalsOf', () => {
  it.each<[PeriodChoice, string]>([
    [{ kind: 'days', days: 90 }, 'R90/P1D/2026-12-03'],
    [{ kind: 'month', month: '2026-11' }, 'R30/P1D/2026-12-01'],
    [
      { kind: 'custom', first: '2026-11-01', last: '2026-11-03' },
      'R3/P1D/2026-11-04',
    ],
  ])('counts the days of %j before an end left out', (choice, intervals) => {
    expect(intervalsOf(choice, TODAY)).toBe(intervals);
  });

  it('ends the open month today, not in the future', () => {
    expect(intervalsOf({ kind: 'month', month: '2026-12' }, TODAY)).toBe(
      'R3/P1D/2026-12-04',
    );
  });
});
