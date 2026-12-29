import { splitTopServices, visibleServices } from './serviceBreakdown';

describe('splitTopServices', () => {
  it('keeps the largest eight and sums the rest', () => {
    const items = Array.from({ length: 10 }, (_, index) => ({
      name: `s${index + 1}`,
      amount: index + 1,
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
});

describe('visibleServices', () => {
  it('leaves out amounts that print as $0.00', () => {
    const visible = visibleServices([
      { name: 'free', amount: 0 },
      { name: 'rounds-to-zero', amount: 0.001 },
      { name: 'paid', amount: 1 },
    ]);

    expect(visible).toEqual([{ name: 'paid', amount: 1 }]);
  });
});
