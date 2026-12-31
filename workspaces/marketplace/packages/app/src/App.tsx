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

// App do front-end novo (NFS): o Marketplace entra pela entrada ./alpha e o pending-changes pelo default export da raiz do
// pacote, pendurado no cabeçalho global da Red Hat (3.2.1, a versão da linha 2.1).
const app = createApp({
  features: [
    catalogPlugin,
    // a busca do cabeçalho global usa o searchApiRef; na RHDH o plugin de busca já vem no app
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
