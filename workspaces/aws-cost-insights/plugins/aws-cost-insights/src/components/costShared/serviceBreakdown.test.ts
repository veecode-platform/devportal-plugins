import {
  serviceTotals,
  splitTopServices,
  visibleServices,
} from './serviceBreakdown';

it('keeps the largest eight services and sums the rest', () => {
  const items = Array.from({ length: 10 }, (_, i) => ({
    name: `s${i + 1}`,
    amount: i + 1,
  }));

  const { shown, rest, restTotal } = splitTopServices(items);

  expect(shown.map(item => item.name)).toEqual([
    's10',
    's9',
    's8',
    's7',
    's6',
    's5',
    's4',
    's3',
  ]);
  expect(rest.map(item => item.name)).toEqual(['s2', 's1']);
  expect(restTotal).toBe(3);
});

it('leaves out amounts that print as $0.00, and sums each service over the days', () => {
  expect(
    visibleServices([
      { name: 'rounds-to-zero', amount: 0.001 },
      { name: 'paid', amount: 1 },
    ]),
  ).toEqual([{ name: 'paid', amount: 1 }]);
  const days = [
    { date: '2026-09-01', a: 1, b: 0 },
    { date: '2026-09-02', a: 2, b: 0, c: 4 },
  ];
  expect(serviceTotals(days, ['a', 'b', 'c'])).toEqual([
    { name: 'c', amount: 4 },
    { name: 'a', amount: 3 },
  ]);
});
