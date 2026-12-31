import { createApp } from '@backstage/frontend-defaults';
import catalogPlugin from '@backstage/plugin-catalog/alpha';
import scaffolderPlugin from '@backstage/plugin-scaffolder/alpha';
import kongPlugin, {
  kongServiceManagerTranslationsModule,
} from '@veecode-platform/backstage-plugin-kong-service-manager';
import kongFieldExtensionsPlugin from '@veecode-platform/backstage-plugin-scaffolder-field-extensions-kong';
import { guestSignInModule } from './signIn';
import '@backstage/ui/css/styles.css';

// App on the new frontend system (NFS): Kong and the scaffolder field come from the default export of each package root.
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
