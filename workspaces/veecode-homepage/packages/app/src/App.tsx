import { createApp } from '@backstage/frontend-defaults';
import catalogPlugin from '@backstage/plugin-catalog/alpha';
import searchPlugin from '@backstage/plugin-search/alpha';
import homepagePlugin, {
  veecodeHomepageTranslationsModule,
} from '@veecode-platform/plugin-veecode-homepage';
import { guestSignInModule } from './signIn';
import '@backstage/ui/css/styles.css';

// App on the new frontend system (NFS): the home page comes from the default export of the package root.
const app = createApp({
  features: [
    catalogPlugin,
    // the home page uses SearchContext (searchApiRef); in RHDH the search plugin comes with the app
    searchPlugin,
    homepagePlugin,
    veecodeHomepageTranslationsModule,
    guestSignInModule,
  ],
});

export default app.createRoot();
