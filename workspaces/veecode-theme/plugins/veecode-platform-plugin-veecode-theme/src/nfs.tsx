import {
  createFrontendModule,
  type FrontendModule,
} from '@backstage/frontend-plugin-api';
import { ThemeBlueprint } from '@backstage/plugin-app-react';
import { VeecodeDarkThemeProvider, VeecodeLightThemeProvider } from './providers';

// The extension has its own name (theme:app/veecode-light) instead of `light`: the portal loads the Red Hat
// theme module after the dynamic plugins, and a later module with the same name would replace this one without warning.
// The theme id is still `light`/`dark`, as in the old configuration: the choice saved in the browser and the theme button
// keep working. For this theme to apply, app-config turns off the built-in ones (see the README).
const lightTheme = ThemeBlueprint.make({
  name: 'veecode-light',
  params: {
    theme: {
      id: 'light',
      title: 'VeeCode Light',
      variant: 'light',
      Provider: VeecodeLightThemeProvider,
    },
  },
});

const darkTheme = ThemeBlueprint.make({
  name: 'veecode-dark',
  params: {
    theme: {
      id: 'dark',
      title: 'VeeCode Dark',
      variant: 'dark',
      Provider: VeecodeDarkThemeProvider,
    },
  },
});

/**
 * VeeCode themes on the new frontend system (NFS). It is a module of the `app` plugin, not a plugin: the themes input of the
 * app accepts only its own extensions.
 */
const veecodeThemeModule: FrontendModule = createFrontendModule({
  pluginId: 'app',
  extensions: [lightTheme, darkTheme],
});

export default veecodeThemeModule;
