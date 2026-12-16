import { createApp } from '@backstage/frontend-defaults';
import catalogPlugin from '@backstage/plugin-catalog/alpha';
import searchPlugin from '@backstage/plugin-search/alpha';
import homepagePlugin, {
  veecodeHomepageTranslationsModule,
} from '@veecode-platform/plugin-veecode-homepage';
import { guestSignInModule } from './signIn';
import '@backstage/ui/css/styles.css';

// App do front-end novo (NFS): a homepage entra pelo default export da raiz do pacote.
const app = createApp({
  features: [
    catalogPlugin,
    // a homepage usa o SearchContext (searchApiRef); na RHDH o plugin de busca já vem no app
    searchPlugin,
    homepagePlugin,
    veecodeHomepageTranslationsModule,
    guestSignInModule,
  ],
});

export default app.createRoot();
