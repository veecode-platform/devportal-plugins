import { createApp } from '@backstage/frontend-defaults';
import catalogPlugin from '@backstage/plugin-catalog/alpha';
import githubWorkflowsPlugin from '@veecode-platform/backstage-plugin-github-workflows';
import { guestSignInModule } from './signIn';
import '@backstage/ui/css/styles.css';

// App do front-end novo (NFS): o GitHub Workflows entra pelo default export da raiz do pacote;
// ./alpha continua exportando o mesmo plugin, para quem já o usava.
const app = createApp({
  features: [catalogPlugin, githubWorkflowsPlugin, guestSignInModule],
});

export default app.createRoot();
