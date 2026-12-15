import { AlertDisplay, OAuthRequestDialog } from '@backstage/core-components';
import { createApp } from '@backstage/app-defaults';
import { AppRouter, FlatRoutes } from '@backstage/core-app-api';
import { Route } from 'react-router-dom';
import { PlatformValuePage } from '@veecode-platform/backstage-plugin-platform-value';

const app = createApp();

const routes = (
  <FlatRoutes>
    <Route path="/adoption-insights" element={<PlatformValuePage />} />
  </FlatRoutes>
);

export default app.createRoot(
  <>
    <AlertDisplay />
    <OAuthRequestDialog />
    <AppRouter>{routes}</AppRouter>
  </>,
);
