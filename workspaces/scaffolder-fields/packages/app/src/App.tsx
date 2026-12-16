import { createApp } from '@backstage/frontend-defaults';
import catalogPlugin from '@backstage/plugin-catalog/alpha';
import scaffolderPlugin from '@backstage/plugin-scaffolder/alpha';
import catalogEntityPrefillPlugin, {
  catalogEntityPrefillTranslationsModule,
} from '@veecode-platform/backstage-plugin-scaffolder-field-catalog-prefill';
import { catalogFixturesModule, scaffolderFixturesModule } from './extra';
import { localSignInModule } from './signIn';
import '@backstage/ui/css/styles.css';

// App do front-end novo (NFS): o campo entra pelo default export da raiz do pacote. Sem backend: catálogo e scaffolder
// respondem com os exemplos de examples/.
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
