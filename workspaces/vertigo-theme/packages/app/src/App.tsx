import { createApp } from '@backstage/frontend-defaults';
import {
  PageBlueprint,
  createFrontendPlugin,
} from '@backstage/frontend-plugin-api';
import vertigoTheme from 'vertigo-platform-plugin-vertigo-theme';
import { localSignInModule } from './signIn';
import '@backstage/ui/css/styles.css';

// Página de demonstração: componentes que leem o tema (cabeçalho e link do Backstage, botões do MUI 5 e da @backstage/ui).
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

// App do front-end novo (NFS): o tema entra pelo default export da raiz do pacote.
const app = createApp({
  features: [vertigoTheme, demoPlugin, localSignInModule],
});

export default app.createRoot();
