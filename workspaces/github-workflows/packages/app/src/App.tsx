import { createApp } from '@backstage/frontend-defaults';
import catalogPlugin from '@backstage/plugin-catalog/alpha';
import githubWorkflowsPlugin from '@veecode-platform/backstage-plugin-github-workflows';
import { guestSignInModule } from './signIn';
import '@backstage/ui/css/styles.css';

// App on the new frontend system (NFS): GitHub Workflows comes from the default export of the package root.
// ./alpha still exports the same plugin, for apps that already import it.
const app = createApp({
  features: [catalogPlugin, githubWorkflowsPlugin, guestSignInModule],
});

export default app.createRoot();
