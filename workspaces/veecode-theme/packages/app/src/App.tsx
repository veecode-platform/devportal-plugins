import { createApp } from '@backstage/frontend-defaults';
import {
  PageBlueprint,
  createFrontendPlugin,
} from '@backstage/frontend-plugin-api';
import veecodeTheme from 'veecode-platform-plugin-veecode-theme';
import { localSignInModule } from './signIn';
import '@backstage/ui/css/styles.css';

// Página de demonstração: componentes que leem o tema (cabeçalho e link do Backstage, botões do MUI 5 e da @backstage/ui).
const demoPlugin = createFrontendPlugin({
  pluginId: 'theme-demo',
  extensions: [
    PageBlueprint.make({
      params: {
        path: '/theme',
        title: 'VeeCode theme',
        noHeader: true,
        loader: () => import('./extra').then(m => <m.ThemeDemoPage />),
      },
    }),
  ],
});

// App do front-end novo (NFS): o tema entra pelo default export da raiz do pacote.
const app = createApp({
  features: [veecodeTheme, demoPlugin, localSignInModule],
});

export default app.createRoot();
