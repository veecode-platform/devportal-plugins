import { ReactNode } from 'react';
import { UnifiedThemeProvider } from '@backstage/theme';
import { veecodeLight } from './themes/veecodeLight';
import { veecodeDark } from './themes/veecodeDark';

// The CSS is imported here, and not in index.ts: the package declares only *.css as side effects, so a bundler that
// consumes a re-export from index.ts skips that file and would drop its CSS import.
// It ships inside the Module-Federation bundle (rhdh-cli plugin export → webpack handles the CSS); see the header of
// ./styles/bui-tokens.css for why it wins over the app's `@backstage/ui/css/styles.css`.
// NOTE: this import breaks `backstage-cli package build` (Rollup) — but that step is not on the dynamic-plugin path
// (export-dynamic depends only on `tsc`), so it's a non-issue for the runtime artifact.
import './styles/bui-tokens.css';
import './styles/empty-state.css';
import './styles/third-party-contrast.css';

/**
 * VeeCode light theme provider.
 *
 * Wired into the app through the dynamic-plugin `themes:` config in
 * dynamic-plugins.default.yaml (`importName: VeecodeLightThemeProvider`,
 * `id: light`) — which makes the DynamicRoot shell drop the like-`id` static
 * theme and use this one instead.
 */
export const VeecodeLightThemeProvider = ({
  children,
}: {
  children?: ReactNode;
}) => <UnifiedThemeProvider theme={veecodeLight}>{children}</UnifiedThemeProvider>;

/** VeeCode dark theme provider (see {@link VeecodeLightThemeProvider}; `id: dark`). */
export const VeecodeDarkThemeProvider = ({
  children,
}: {
  children?: ReactNode;
}) => <UnifiedThemeProvider theme={veecodeDark}>{children}</UnifiedThemeProvider>;
