import { createApp } from '@backstage/frontend-defaults';
import catalogPlugin from '@backstage/plugin-catalog/alpha';
import costInsightsPlugin, {
  costInsightsTranslationsModule,
} from '@veecode-platform/plugin-aws-cost-insights';
import { guestSignInModule } from './signIn';
import '@backstage/ui/css/styles.css';

// App on the new frontend system (NFS): AWS Cost Insights comes from the default export of the package root.
const app = createApp({
  features: [
    catalogPlugin,
    costInsightsPlugin,
    costInsightsTranslationsModule,
    guestSignInModule,
  ],
});

export default app.createRoot();
