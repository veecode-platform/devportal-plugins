import {
  createFrontendModule,
  type FrontendModule,
} from '@backstage/frontend-plugin-api';
import { TranslationBlueprint } from '@backstage/plugin-app-react';
import { GlobalHeaderComponentBlueprint } from '@red-hat-developer-hub/backstage-plugin-global-header';
import { toggleThemeTranslations } from './translations';

// Same name as the Red Hat item, which this one replaces (VeeCode logo when app.branding.fullLogo is not set).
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

// Extra item: it sits between Self-service (90) and the favorites (85).
const toggleTheme = GlobalHeaderComponentBlueprint.make({
  name: 'toggle-theme',
  params: {
    priority: 87,
    loader: async () => (await import('./ToggleTheme')).ToggleTheme,
  },
});

/**
 * VeeCode header on the new frontend system (NFS): a module of the `global-header` plugin from Red Hat, which draws the header
 * and the other items (search, Self-service, favorites, applications, help, notifications and profile).
 */
const veecodeGlobalHeaderModule: FrontendModule = createFrontendModule({
  pluginId: 'global-header',
  extensions: [companyLogo, toggleTheme],
});

export default veecodeGlobalHeaderModule;

/** Translations: the app accepts translation resources only from a module of the `app` plugin. */
export const veecodeGlobalHeaderTranslationsModule = createFrontendModule({
  pluginId: 'app',
  extensions: [
    TranslationBlueprint.make({
      name: 'veecode-global-header-translations',
      params: { resource: toggleThemeTranslations },
    }),
  ],
});
