import { createApp } from '@backstage/frontend-defaults';
import catalogPlugin from '@backstage/plugin-catalog/alpha';
import kongPlugin, {
  kongServiceManagerTranslationsModule,
} from '@veecode-platform/backstage-plugin-kong-service-manager';
import { guestSignInModule } from './signIn';
import '@backstage/ui/css/styles.css';

// App do front-end novo (NFS): o Kong entra pelo default export da raiz do pacote.
const app = createApp({
  features: [
    catalogPlugin,
    kongPlugin,
    kongServiceManagerTranslationsModule,
    guestSignInModule,
  ],
});

export default app.createRoot();
