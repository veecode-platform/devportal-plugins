import { describeDelta, formatMonth, previousMonth } from './format';

it('names the month in the reader language and steps back across a year', () => {
  expect(formatMonth('2026-11', 'en-US')).toBe('November 2026');
  expect(formatMonth('2026-11', 'pt-BR')).toBe('Novembro de 2026');
  expect(previousMonth('2026-01')).toBe('2025-12');
});

it('describes a month-to-month move in dollars, or as same or nothing', () => {
  expect(describeDelta(null, 10)).toEqual({ kind: 'none' });
  expect(describeDelta(10.4, 10)).toEqual({ kind: 'same' });
  expect(describeDelta(101.5, 100)).toEqual({ kind: 'same' });
  expect(describeDelta(30, 40)).toEqual({ kind: 'down', amount: 10 });
  expect(describeDelta(50, 40)).toEqual({ kind: 'up', amount: 10 });
});
