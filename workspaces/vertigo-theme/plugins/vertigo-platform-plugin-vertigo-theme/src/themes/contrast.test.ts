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
