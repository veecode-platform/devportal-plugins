import { makeComponents } from './components';

const colors = {
  primary: '#00857a',
  primaryHover: '#005d55',
  onPrimary: '#ffffff',
  radius: 8,
};

const labelStyles = (dark: boolean) =>
  (makeComponents({ ...colors, dark }) as Record<string, any>)
    .BackstageHeaderLabel?.styleOverrides;

describe('labels of the page header', () => {
  it('are dark on the bright header of the light theme', () => {
    expect(labelStyles(false)).toEqual({
      label: { color: '#001110' },
      value: { color: '#001110' },
    });
  });

  it('keep the default color on the header of the dark theme', () => {
    expect(labelStyles(true)).toBeUndefined();
  });
});
