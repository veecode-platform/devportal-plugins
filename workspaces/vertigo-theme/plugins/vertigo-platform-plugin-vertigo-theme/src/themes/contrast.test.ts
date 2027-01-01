import { makeComponents } from './components';
import { tokens } from './tokens';

const luminance = (hex: string) => {
  const [r, g, b] = [1, 3, 5]
    .map(i => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map(c => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

const contrast = (a: string, b: string) => {
  const [low, high] = [luminance(a), luminance(b)].sort((x, y) => x - y);
  return (high + 0.05) / (low + 0.05);
};

describe('column titles', () => {
  // The second background of each mode is that of an elevated paper.
  it.each([
    ['light', tokens.brand.paper],
    ['light', tokens.brand.canvas],
    ['dark', tokens.brand.dark.paper],
    ['dark', '#232b36'],
  ] as const)('are readable in the %s theme on %s', (mode, background) => {
    const cell = makeComponents(mode)?.MuiTableCell?.styleOverrides
      ?.head as unknown as { color: string };
    expect(contrast(cell.color, background)).toBeGreaterThanOrEqual(4.5);
  });
});

// Selected and idle texts sit on the page, on a card, on an elevated card and,
// when selected, on those with the selection or hover overlay on top.
describe('tabs and filters of the dark theme', () => {
  const blend = (top: number[], alpha: number, hex: string) =>
    `#${[1, 3, 5]
      .map((i, c) =>
        Math.round(
          top[c] * alpha + parseInt(hex.slice(i, i + 2), 16) * (1 - alpha),
        )
          .toString(16)
          .padStart(2, '0'),
      )
      .join('')}`;
  const surfaces = [
    tokens.brand.dark.canvas,
    tokens.brand.dark.paper,
    '#232b36',
  ];
  const overrides = (name: string) =>
    (makeComponents('dark') as Record<string, any>)[name].styleOverrides;

  it.each(['MuiTab', 'MuiMenuItem', 'MuiListItemButton'])(
    '%s is readable when selected',
    name => {
      const { color } = overrides(name).root['&.Mui-selected'];
      for (const surface of surfaces) {
        for (const background of [
          surface,
          blend([233, 238, 252], 0.06, surface),
          blend([255, 255, 255], 0.16, surface),
        ]) {
          expect(contrast(color, background)).toBeGreaterThanOrEqual(4.5);
        }
      }
    },
  );

  it('a tab that is not selected is readable', () => {
    // Material UI v4 fades it to 0.7 unless the theme says otherwise
    const opacity = overrides('MuiTab').textColorInherit?.opacity ?? 0.7;
    const text = [1, 3, 5].map(i =>
      parseInt(tokens.brand.dark.textSecondary.slice(i, i + 2), 16),
    );
    for (const surface of surfaces) {
      const color = blend(text, opacity, surface);
      expect(contrast(color, surface)).toBeGreaterThanOrEqual(4.5);
    }
  });
});
