import {
  describeDelta,
  formatMonth,
  formatShare,
  formatUsd,
  previousMonth,
} from './format';

describe('formatUsd', () => {
  it.each([
    [1.5, '$1.50'],
    [0, '$0.00'],
    [-3.2, '-$3.20'],
    [-0.001, '$0.00'],
  ])('writes %s dollars as %s', (value, text) => {
    expect(formatUsd(value, 'en-US')).toBe(text);
  });

  it('follows the reader language', () => {
    expect(formatUsd(1234.5, 'pt-BR')).toBe('US$\u00a01.234,50');
  });
});

describe('formatShare', () => {
  it.each([
    [0.5454, '54.5%'],
    [0, '0%'],
    [0.0004, '<0.1%'],
  ])('writes %s as %s, never a small share as zero', (share, text) => {
    expect(formatShare(share, 'en-US')).toBe(text);
  });
});

describe('formatMonth', () => {
  it('names the month in the reader language', () => {
    expect(formatMonth('2026-11', 'en-US')).toBe('November 2026');
    expect(formatMonth('2026-11', 'pt-BR')).toBe('Novembro de 2026');
  });
});

describe('previousMonth', () => {
  it('steps back across a year boundary', () => {
    expect(previousMonth('2026-11')).toBe('2026-10');
    expect(previousMonth('2026-01')).toBe('2025-12');
  });
});

describe('describeDelta', () => {
  it('has nothing to compare when either month is missing', () => {
    expect(describeDelta(null, 10)).toEqual({ kind: 'none' });
    expect(describeDelta(10, null)).toEqual({ kind: 'none' });
  });

  it('treats a move under 50 cents or under 2% as the same', () => {
    expect(describeDelta(10.4, 10)).toEqual({ kind: 'same' });
    expect(describeDelta(101.5, 100)).toEqual({ kind: 'same' });
  });

  it('reports a larger move in dollars', () => {
    const up = describeDelta(48.95, 40);
    expect(up.kind).toBe('up');
    expect(up.kind === 'up' && up.amount).toBeCloseTo(8.95);
    expect(describeDelta(30, 40)).toEqual({ kind: 'down', amount: 10 });
  });
});
