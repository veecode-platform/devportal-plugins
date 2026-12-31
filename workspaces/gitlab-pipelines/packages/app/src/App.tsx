import { createApp } from '@backstage/frontend-defaults';
import catalogPlugin from '@backstage/plugin-catalog/alpha';
import gitlabPipelinesPlugin from '@veecode-platform/backstage-plugin-gitlab-pipelines';
import { guestSignInModule } from './signIn';
import '@backstage/ui/css/styles.css';

// App on the new frontend system (NFS): GitLab Pipelines comes from the default export of the package root.
const app = createApp({
  features: [catalogPlugin, gitlabPipelinesPlugin, guestSignInModule],
});

export default app.createRoot();
