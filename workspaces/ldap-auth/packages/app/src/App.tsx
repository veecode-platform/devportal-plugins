import { createApp } from '@backstage/frontend-defaults';
import catalogPlugin from '@backstage/plugin-catalog/alpha';
import ldapSignInModule from '@veecode-platform/backstage-plugin-ldap-auth';
import '@backstage/ui/css/styles.css';

// App on the new frontend system (NFS): the LDAP sign-in page comes from the default export of the package root.
const app = createApp({ features: [catalogPlugin, ldapSignInModule] });

export default app.createRoot();
