import { createApp } from '@backstage/frontend-defaults';
import catalogPlugin from '@backstage/plugin-catalog/alpha';
import notificationsPlugin from '@backstage/plugin-notifications/alpha';
import scaffolderPlugin from '@backstage/plugin-scaffolder/alpha';
import searchPlugin from '@backstage/plugin-search/alpha';
import signalsPlugin from '@backstage/plugin-signals/alpha';
import userSettingsPlugin from '@backstage/plugin-user-settings/alpha';
import globalHeaderPlugin, {
  globalHeaderModule,
  globalHeaderTranslationsModule,
} from '@red-hat-developer-hub/backstage-plugin-global-header';
import veecodeGlobalHeaderModule, {
  veecodeGlobalHeaderTranslationsModule,
} from '@veecode-platform/plugin-veecode-global-header';
import { guestSignInModule } from './signIn';
import '@backstage/ui/css/styles.css';

// App on the new frontend system (NFS): the header is the one from Red Hat, and the VeeCode items join it through the default
// export of the package root.
const app = createApp({
  features: [
    catalogPlugin,
    notificationsPlugin,
    scaffolderPlugin,
    searchPlugin,
    signalsPlugin,
    userSettingsPlugin,
    globalHeaderPlugin,
    globalHeaderModule,
    globalHeaderTranslationsModule,
    veecodeGlobalHeaderModule,
    veecodeGlobalHeaderTranslationsModule,
    guestSignInModule,
  ],
});

export default app.createRoot();
