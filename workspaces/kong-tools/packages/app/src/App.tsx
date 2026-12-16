import { createApp } from '@backstage/frontend-defaults';
import catalogPlugin from '@backstage/plugin-catalog/alpha';
import scaffolderPlugin from '@backstage/plugin-scaffolder/alpha';
import kongPlugin, {
  kongServiceManagerTranslationsModule,
} from '@veecode-platform/backstage-plugin-kong-service-manager';
import kongFieldExtensionsPlugin from '@veecode-platform/backstage-plugin-scaffolder-field-extensions-kong';
import { guestSignInModule } from './signIn';
import '@backstage/ui/css/styles.css';

// App do front-end novo (NFS): o Kong e o campo do scaffolder entram pelo default export da raiz de cada pacote.
const app = createApp({
  features: [
    catalogPlugin,
    kongPlugin,
    kongServiceManagerTranslationsModule,
    scaffolderPlugin,
    kongFieldExtensionsPlugin,
    guestSignInModule,
  ],
});

export default app.createRoot();
