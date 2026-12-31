import { createApp } from '@backstage/frontend-defaults';
import {
  PageBlueprint,
  createFrontendPlugin,
} from '@backstage/frontend-plugin-api';
import vertigoTheme from 'vertigo-platform-plugin-vertigo-theme';
import { localSignInModule } from './signIn';
import '@backstage/ui/css/styles.css';

// Demo page: components that read the theme (Backstage header and link, buttons of MUI 5 and @backstage/ui).
const demoPlugin = createFrontendPlugin({
  pluginId: 'theme-demo',
  extensions: [
    PageBlueprint.make({
      params: {
        path: '/theme',
        title: 'Vertigo theme',
        noHeader: true,
        loader: () => import('./extra').then(m => <m.ThemeDemoPage />),
      },
    }),
  ],
});

// App on the new frontend system (NFS): the theme comes from the default export of the package root.
const app = createApp({
  features: [vertigoTheme, demoPlugin, localSignInModule],
});

export default app.createRoot();
