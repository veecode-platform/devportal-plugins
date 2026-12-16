import { createApp } from '@backstage/frontend-defaults';
import catalogPlugin from '@backstage/plugin-catalog/alpha';
import gitlabPipelinesPlugin from '@veecode-platform/backstage-plugin-gitlab-pipelines';
import { guestSignInModule } from './signIn';
import '@backstage/ui/css/styles.css';

// App do front-end novo (NFS): o GitLab Pipelines entra pelo default export da raiz do pacote.
const app = createApp({
  features: [catalogPlugin, gitlabPipelinesPlugin, guestSignInModule],
});

export default app.createRoot();
