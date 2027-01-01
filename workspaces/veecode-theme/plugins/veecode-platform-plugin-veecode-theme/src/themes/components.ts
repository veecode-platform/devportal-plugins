import type { UnifiedThemeOptions } from '@backstage/theme';
import { buttonGuard, denseTableCell, tableCellWrap, type ButtonGuardColors } from './buttonGuard';

/**
 * MUI v5 component overrides shared by the VeeCode light & dark themes.
 *
 * This is where most of the "doesn't look like stock Backstage" lives. Keep it
 * tasteful and version-resilient — prefer `styleOverrides.root` tweaks over
 * deep class-key selectors, which break across MUI minors.
 *
 * A factory: the button guard needs the palette colors of each mode.
 */
export const makeComponents = (colors: ButtonGuardColors) => ({
  MuiButton: {
    styleOverrides: {
      ...buttonGuard(colors),
      root: {
        textTransform: 'none',
        borderRadius: 8,
        ...buttonGuard(colors).root,
      },
    },
  },
  MuiTableCell: {
    styleOverrides: {
      root: { ...tableCellWrap, ...denseTableCell },
    },
  },
  MuiTab: {
    styleOverrides: {
      root: { textTransform: 'none' },
    },
  },
  MuiCard: {
    styleOverrides: {
      root: { borderRadius: 12 },
    },
  },
  // The header band of the light theme is bright on the side of the labels, where
  // white text (80% opaque in the values) has a contrast of about 2.
  ...(!colors.dark && {
    BackstageHeaderLabel: {
      styleOverrides: {
        label: { color: '#001110' },
        value: { color: '#001110' },
      },
    },
  }),
  MuiChip: {
    styleOverrides: {
      root: { borderRadius: 6 },
    },
  },
  /**
   * Scroll contract for the 4.x shell (RHDH 2.1). The image always loads a global
   * CSS rule from the Red Hat theme package (@red-hat-developer-hub/backstage-plugin-theme,
   * bui/component-overrides.css) that, from 600px up, pins `html` and `#root` to
   * the window height with `overflow: hidden`. The Red Hat theme compensates by
   * making BackstageSidebarPage (the box around menu and content) the only
   * scroll container; a theme that does not do the same leaves every page longer
   * than the window cut at the bottom. This block keeps that contract: the box
   * takes the window height minus the global header, when there is one, and
   * scrolls its own content.
   */
  BackstageSidebarPage: {
    styleOverrides: {
      root: {
        '@media (min-width: 600px)': {
          boxSizing: 'border-box',
          height: '100vh',
          maxHeight: '100vh',
          minHeight: '0 !important',
          overflowX: 'hidden',
          overflowY: 'auto',
          overscrollBehavior: 'none',
          ':root:has(#global-header) &': {
            height: 'calc(100vh - var(--rhdh-global-header-height, 64px)) !important',
            maxHeight: 'calc(100vh - var(--rhdh-global-header-height, 64px)) !important',
          },
        },
      },
    },
  },
  // Cast: BackstageSidebarPage is a valid Backstage override key applied at
  // runtime, but it is not in the MUI Components type that
  // UnifiedThemeOptions['components'] resolves to.
}) as UnifiedThemeOptions['components'];
