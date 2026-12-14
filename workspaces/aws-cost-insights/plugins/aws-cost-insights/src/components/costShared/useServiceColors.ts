import { useTheme } from '@material-ui/core/styles';

// Series colors come from the theme, so they follow the light and dark modes.
// The main shade of each hue comes first, then the light and dark shades, so
// the first six services already differ in hue.
export function useServiceColors(): ReadonlyArray<string> {
  const { palette } = useTheme();
  const hues = [
    palette.primary,
    palette.success,
    palette.warning,
    palette.error,
    palette.secondary,
    palette.info,
  ];
  return [
    ...hues.map(hue => hue.main),
    ...hues.map(hue => hue.light),
    ...hues.map(hue => hue.dark),
  ];
}

// A service keeps the color of its place in the service list. A name that is
// not in the list, such as the total series, takes the first color.
export function serviceColorOf(
  order: ReadonlyArray<string>,
  colors: ReadonlyArray<string>,
): (name: string) => string {
  return name => {
    const index = order.indexOf(name);
    return colors[(index < 0 ? 0 : index) % colors.length];
  };
}
