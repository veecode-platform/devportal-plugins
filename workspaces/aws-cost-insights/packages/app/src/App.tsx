import { createApp } from '@backstage/frontend-defaults';
import catalogPlugin from '@backstage/plugin-catalog/alpha';
import costInsightsPlugin, {
  costInsightsTranslationsModule,
} from '@veecode-platform/plugin-aws-cost-insights';
import { guestSignInModule } from './signIn';
import '@backstage/ui/css/styles.css';

// App do front-end novo (NFS): o AWS Cost Insights entra pelo default export da raiz do pacote.
const app = createApp({
  features: [
    catalogPlugin,
    costInsightsPlugin,
    costInsightsTranslationsModule,
    guestSignInModule,
  ],
});

export default app.createRoot();
