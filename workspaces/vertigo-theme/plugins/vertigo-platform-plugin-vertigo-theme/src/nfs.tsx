import {
  createFrontendModule,
  type FrontendModule,
} from '@backstage/frontend-plugin-api';
import { ThemeBlueprint } from '@backstage/plugin-app-react';
import { VertigoDarkThemeProvider, VertigoLightThemeProvider } from './providers';

// The extension has its own name (theme:app/vertigo-light) instead of `light`: the portal loads the Red Hat
// theme module after the dynamic plugins, and a later module with the same name would replace this one without warning.
// The theme id is still `light`/`dark`, as in the old configuration: the choice saved in the browser and the theme button
// keep working. For this theme to apply, app-config turns off the built-in ones (see the README).
const lightTheme = ThemeBlueprint.make({
  name: 'vertigo-light',
  params: {
    theme: {
      id: 'light',
      title: 'Vertigo Light',
      variant: 'light',
      Provider: VertigoLightThemeProvider,
    },
  },
});

const darkTheme = ThemeBlueprint.make({
  name: 'vertigo-dark',
  params: {
    theme: {
      id: 'dark',
      title: 'Vertigo Dark',
      variant: 'dark',
      Provider: VertigoDarkThemeProvider,
    },
  },
});

/**
 * Vertigo themes on the new frontend system (NFS). It is a module of the `app` plugin, not a plugin: the themes input of the
 * app accepts only its own extensions.
 */
const vertigoThemeModule: FrontendModule = createFrontendModule({
  pluginId: 'app',
  extensions: [lightTheme, darkTheme],
});

export default vertigoThemeModule;
