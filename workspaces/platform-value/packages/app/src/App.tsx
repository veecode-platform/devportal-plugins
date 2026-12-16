import { createApp } from '@backstage/frontend-defaults';
import catalogPlugin from '@backstage/plugin-catalog/alpha';
import adoptionInsightsPlugin from '@red-hat-developer-hub/backstage-plugin-adoption-insights';
import platformValuePlugin, {
  platformValueTranslationsModule,
} from '@veecode-platform/backstage-plugin-platform-value';
import { guestSignInModule } from './signIn';
import '@backstage/ui/css/styles.css';

// App do front-end novo (NFS): a página entra pelo default export da raiz do pacote, e o app-config prende a página
// Adoption Insights da Red Hat à aba Adoption dela.
const app = createApp({
  features: [
    catalogPlugin, // a página da Red Hat lê o catálogo
    platformValuePlugin,
    platformValueTranslationsModule,
    adoptionInsightsPlugin,
    guestSignInModule,
  ],
});

export default app.createRoot();
