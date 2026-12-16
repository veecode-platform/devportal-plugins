import {
  createFrontendModule,
  type FrontendModule,
} from '@backstage/frontend-plugin-api';
import { TranslationBlueprint } from '@backstage/plugin-app-react';
import { GlobalHeaderComponentBlueprint } from '@red-hat-developer-hub/backstage-plugin-global-header';
import { toggleThemeTranslations } from './translations';

// Mesmo nome do item da Red Hat: este o substitui (logo da VeeCode quando não há app.branding.fullLogo).
const companyLogo = GlobalHeaderComponentBlueprint.make({
  name: 'company-logo',
  params: {
    priority: 200,
    loader: async () => {
      const { CompanyLogo } = await import(
        '../components/CompanyLogo/CompanyLogo'
      );
      return () => <CompanyLogo to="/" />;
    },
  },
});

// Item a mais: fica entre o Self-service (90) e os favoritos (85).
const toggleTheme = GlobalHeaderComponentBlueprint.make({
  name: 'toggle-theme',
  params: {
    priority: 87,
    loader: async () => (await import('./ToggleTheme')).ToggleTheme,
  },
});

/**
 * Cabeçalho da VeeCode no front-end novo (NFS): módulo do plugin `global-header` da Red Hat, que desenha o cabeçalho e os
 * outros itens (busca, Self-service, favoritos, aplicações, ajuda, notificações e perfil).
 */
const veecodeGlobalHeaderModule: FrontendModule = createFrontendModule({
  pluginId: 'global-header',
  extensions: [companyLogo, toggleTheme],
});

export default veecodeGlobalHeaderModule;

/** Traduções: o app só aceita recursos de tradução vindos de um módulo do plugin `app`. */
export const veecodeGlobalHeaderTranslationsModule = createFrontendModule({
  pluginId: 'app',
  extensions: [
    TranslationBlueprint.make({
      name: 'veecode-global-header-translations',
      params: { resource: toggleThemeTranslations },
    }),
  ],
});
