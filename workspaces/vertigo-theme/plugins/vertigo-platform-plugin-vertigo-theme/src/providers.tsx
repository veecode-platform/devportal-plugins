import { ReactNode } from 'react';
import { UnifiedThemeProvider } from '@backstage/theme';
import { vertigoLight } from './themes/vertigoLight';
import { vertigoDark } from './themes/vertigoDark';

// The CSS is imported here, and not in index.ts: the package declares only *.css as side effects, so a bundler that
// consumes a re-export from index.ts skips that file and would drop its CSS imports.
// Geist Sans (self-hosted via @fontsource) — the theme's fontFamily points at
// "Geist Sans"; these imports bundle the woff2 so it actually loads inside the
// Module-Federation bundle (rhdh-cli plugin export → webpack handles the CSS +
// font files).
// NOTE: these CSS imports break `backstage-cli package build` (Rollup) — but
// that step is not on the dynamic-plugin path (export-dynamic depends only on
// `tsc`), so it's a non-issue for the runtime artifact.
//
// bui-tokens.css was removed from the bundle: the audit proved the DevPortal UI
// renders in MUI today (zero `[class*="bui-"]` elements on screen), so BUI token
// overrides paint nothing. Parked at _scratch/future-proofing/bui-tokens.css for
// when/if the portal migrates components to @backstage/ui.
import '@fontsource/geist-sans/400.css';
import '@fontsource/geist-sans/500.css';
import '@fontsource/geist-sans/600.css';
import '@fontsource/geist-sans/700.css';

// Global CSS for v4-layer fixes the theme's component overrides can't reach
// (createUnifiedTheme drops nested selectors for the v4 translation). See the
// file header for the full rationale.
import './styles/component-fixes.css';
import './styles/third-party-contrast.css';
import './styles/empty-state.css';

/**
 * Vertigo light theme provider.
 *
 * Wired into the app through the dynamic-plugin `themes:` config
 * (`importName: VertigoLightThemeProvider`, `id: light`) — which makes the
 * DynamicRoot shell drop the like-`id` static theme and use this one instead.
 */
export const VertigoLightThemeProvider = ({
  children,
}: {
  children?: ReactNode;
}) => <UnifiedThemeProvider theme={vertigoLight}>{children}</UnifiedThemeProvider>;

/** Vertigo dark theme provider (see {@link VertigoLightThemeProvider}; `id: dark`). */
export const VertigoDarkThemeProvider = ({
  children,
}: {
  children?: ReactNode;
}) => <UnifiedThemeProvider theme={vertigoDark}>{children}</UnifiedThemeProvider>;
