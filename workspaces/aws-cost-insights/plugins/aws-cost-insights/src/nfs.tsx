import {
  ApiBlueprint,
  PageBlueprint,
  createFrontendModule,
  createFrontendPlugin,
  discoveryApiRef,
  fetchApiRef,
} from '@backstage/frontend-plugin-api';
import { TranslationBlueprint } from '@backstage/plugin-app-react';
import { EntityContentBlueprint } from '@backstage/plugin-catalog-react/alpha';
import { catalogApiRef } from '@backstage/plugin-catalog-react';
import { costInsightsApiRef } from '@backstage-community/plugin-cost-insights';
import MonetizationOnIcon from '@material-ui/icons/MonetizationOn';
import { CostExplorerClient } from './api';
import { rootRouteRef } from './routes';
import { costInsightsTranslations } from './translations';

// New frontend system (NFS). Where each part of the old wiring went (dynamicPlugins in the values):
//   API costInsightsApiRef                                   -> ApiBlueprint
//   appIcons costInsightsIcon + dynamicRoutes /cost-insights CostInsightsPage
//     + menuItem / menuItems (priority 70)                    -> PageBlueprint with title and icon (menu by discovery;
//                                                                priority 70 has no parameter: gap)
//   entityTabs /costs "AWS Cost Insights" + mountPoints entity.page.costs/cards
//     EntityAppCostContent                                   -> EntityContentBlueprint (path costs). The whole tab: the cost of the month
//                                                               of the application and, for a user with the permission to read costs,
//                                                               the AWS and cluster cards
//   translations                                             -> TranslationBlueprint in a module of the app

const costApi = ApiBlueprint.make({
  params: defineParams =>
    defineParams({
      api: costInsightsApiRef,
      deps: {
        discoveryApi: discoveryApiRef,
        fetchApi: fetchApiRef,
        catalogApi: catalogApiRef,
      },
      factory: ({ discoveryApi, fetchApi, catalogApi }) =>
        new CostExplorerClient(discoveryApi, fetchApi, catalogApi),
    }),
});

const costPage = PageBlueprint.make({
  params: {
    path: '/cost-insights',
    title: 'AWS Cost Insights',
    icon: <MonetizationOnIcon fontSize="inherit" />,
    routeRef: rootRouteRef,
    // The page has its own frame (Page/Header). Without this, the new system adds a second header (backstage-api-changes,
    // "NFS page components — no page shell"). title and icon still apply to the menu item.
    noHeader: true,
    loader: () =>
      import('./components/CleanCostInsightsPage').then(m => (
        <m.CleanCostInsightsPage />
      )),
  },
});

const costEntityContent = EntityContentBlueprint.make({
  name: 'costs',
  params: {
    path: 'costs',
    title: 'AWS Cost Insights',
    loader: () =>
      import('./components/AppCostTab').then(m => <m.EntityAppCostContent />),
  },
});

/** AWS Cost Insights on the new frontend system (NFS). */
export default createFrontendPlugin({
  pluginId: 'aws-cost-insights',
  title: 'AWS Cost Insights',
  icon: <MonetizationOnIcon fontSize="inherit" />,
  extensions: [costApi, costPage, costEntityContent],
  routes: { root: rootRouteRef },
});

/** Translations of AWS Cost Insights, registered in the app (pluginId app). */
export const costInsightsTranslationsModule = createFrontendModule({
  pluginId: 'app',
  extensions: [
    TranslationBlueprint.make({
      name: 'aws-cost-insights',
      params: { resource: costInsightsTranslations as any },
    }),
  ],
});
