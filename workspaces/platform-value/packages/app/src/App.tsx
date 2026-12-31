import { createApp } from '@backstage/frontend-defaults';
import catalogPlugin from '@backstage/plugin-catalog/alpha';
import adoptionInsightsPlugin from '@red-hat-developer-hub/backstage-plugin-adoption-insights';
import platformValuePlugin, {
  platformValueTranslationsModule,
} from '@veecode-platform/backstage-plugin-platform-value';
import { guestSignInModule } from './signIn';
import '@backstage/ui/css/styles.css';

// App on the new frontend system (NFS): the page comes from the default export of the package root, and app-config attaches
// the Adoption Insights page from Red Hat to its Adoption tab.
const app = createApp({
  features: [
    catalogPlugin, // the Red Hat page reads the catalog
    platformValuePlugin,
    platformValueTranslationsModule,
    adoptionInsightsPlugin,
    guestSignInModule,
  ],
});

export default app.createRoot();
