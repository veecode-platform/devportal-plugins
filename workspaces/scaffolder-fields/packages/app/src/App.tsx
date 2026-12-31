import { createApp } from '@backstage/frontend-defaults';
import catalogPlugin from '@backstage/plugin-catalog/alpha';
import scaffolderPlugin from '@backstage/plugin-scaffolder/alpha';
import catalogEntityPrefillPlugin, {
  catalogEntityPrefillTranslationsModule,
} from '@veecode-platform/backstage-plugin-scaffolder-field-catalog-prefill';
import { catalogFixturesModule, scaffolderFixturesModule } from './extra';
import { localSignInModule } from './signIn';
import '@backstage/ui/css/styles.css';

// App on the new frontend system (NFS): the field comes from the default export of the package root. No backend: the catalog
// and the scaffolder answer with the samples in examples/.
const app = createApp({
  features: [
    catalogPlugin,
    catalogFixturesModule,
    scaffolderPlugin,
    scaffolderFixturesModule,
    catalogEntityPrefillPlugin,
    catalogEntityPrefillTranslationsModule,
    localSignInModule,
  ],
});

export default app.createRoot();
