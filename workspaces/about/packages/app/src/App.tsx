import { createApp } from '@backstage/frontend-defaults';
import catalogPlugin from '@backstage/plugin-catalog/alpha';
import aboutPlugin from '@veecode-platform/backstage-plugin-about';
import { guestSignInModule } from './signIn';
import '@backstage/ui/css/styles.css';

// App on the new frontend system (NFS): About comes from the default export of the package root.
const app = createApp({
  features: [catalogPlugin, aboutPlugin, guestSignInModule],
});

export default app.createRoot();
