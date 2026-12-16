import {
  createFrontendModule,
  type FrontendModule,
} from '@backstage/frontend-plugin-api';
import { ThemeBlueprint } from '@backstage/plugin-app-react';
import { VertigoDarkThemeProvider, VertigoLightThemeProvider } from './providers';

// O nome da extensão é próprio (theme:app/vertigo-light), e não `light`: o portal carrega o módulo de temas da Red Hat
// depois dos plugins dinâmicos, e um módulo posterior com o mesmo nome substituiria este sem aviso.
// O id do tema continua `light`/`dark`, o mesmo da configuração antiga: a escolha já gravada no navegador e o botão de
// trocar de tema seguem valendo. Para este tema valer, o app-config desliga os de fábrica (ver o README).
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
 * Temas Vertigo no front-end novo (NFS). É um módulo do plugin `app`, e não um plugin: a entrada de temas do app só aceita
 * extensões dele.
 */
const vertigoThemeModule: FrontendModule = createFrontendModule({
  pluginId: 'app',
  extensions: [lightTheme, darkTheme],
});

export default vertigoThemeModule;
