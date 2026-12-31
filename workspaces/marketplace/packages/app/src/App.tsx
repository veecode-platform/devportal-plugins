import { createApp } from '@backstage/frontend-defaults';
import catalogPlugin from '@backstage/plugin-catalog/alpha';
import searchPlugin from '@backstage/plugin-search/alpha';
import globalHeaderPlugin, {
  globalHeaderModule,
} from '@red-hat-developer-hub/backstage-plugin-global-header';
import marketplacePlugin, {
  extensionsTranslationsModule,
} from 'devportal-marketplace-frontend/alpha';
import pendingChangesPlugin, {
  pendingChangesTranslationsModule,
} from 'devportal-pending-changes';
import { guestSignInModule } from './signIn';
import '@backstage/ui/css/styles.css';

// App on the new frontend system (NFS): the Marketplace comes from the ./alpha entry, and pending-changes from the default
// export of the package root, attached to the Red Hat global header (3.2.1, the version of the 2.1 line).
const app = createApp({
  features: [
    catalogPlugin,
    // the search of the global header uses searchApiRef; in RHDH the search plugin comes with the app
    searchPlugin,
    globalHeaderPlugin,
    globalHeaderModule,
    marketplacePlugin,
    extensionsTranslationsModule,
    pendingChangesPlugin,
    pendingChangesTranslationsModule,
    guestSignInModule,
  ],
});

export default app.createRoot();
