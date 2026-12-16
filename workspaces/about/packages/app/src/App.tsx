import { createApp } from '@backstage/frontend-defaults';
import catalogPlugin from '@backstage/plugin-catalog/alpha';
import aboutPlugin from '@veecode-platform/backstage-plugin-about';
import { guestSignInModule } from './signIn';
import '@backstage/ui/css/styles.css';

// App do front-end novo (NFS): o About entra pelo default export da raiz do pacote.
const app = createApp({
  features: [catalogPlugin, aboutPlugin, guestSignInModule],
});

export default app.createRoot();
