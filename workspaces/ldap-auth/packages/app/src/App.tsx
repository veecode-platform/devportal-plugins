import { createApp } from '@backstage/frontend-defaults';
import catalogPlugin from '@backstage/plugin-catalog/alpha';
import ldapSignInModule from '@veecode-platform/backstage-plugin-ldap-auth';
import '@backstage/ui/css/styles.css';

// App do front-end novo (NFS): a página de entrada LDAP entra pelo default export da raiz do pacote.
const app = createApp({ features: [catalogPlugin, ldapSignInModule] });

export default app.createRoot();
