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

// Front-end novo (NFS). Equivalências da fiação antiga (dynamicPlugins do values):
//   API costInsightsApiRef                                   -> ApiBlueprint
//   appIcons costInsightsIcon + dynamicRoutes /cost-insights CostInsightsPage
//     + menuItem / menuItems (priority 70)                    -> PageBlueprint com title e icon (menu por descoberta;
//                                                                a prioridade 70 não tem parâmetro: lacuna)
//   entityTabs /costs "AWS Cost Insights" + mountPoints entity.page.costs/cards
//     EntityAppCostContent                                   -> EntityContentBlueprint (path costs). É a aba inteira: o custo do mês
//                                                               da aplicação e, para quem tem a permissão de leitura de custo, os
//                                                               cartões da AWS e do cluster
//   traduções                                                -> TranslationBlueprint num módulo do app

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
    // A página tem moldura própria (Page/Header); sem isto o NFS põe um segundo cabeçalho (backstage-api-changes,
    // "NFS page components — no page shell"). title e icon continuam valendo para o item de menu.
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

/** AWS Cost Insights no front-end novo (NFS). */
export default createFrontendPlugin({
  pluginId: 'aws-cost-insights',
  title: 'AWS Cost Insights',
  icon: <MonetizationOnIcon fontSize="inherit" />,
  extensions: [costApi, costPage, costEntityContent],
  routes: { root: rootRouteRef },
});

/** Traduções do AWS Cost Insights, registradas no app (pluginId app). */
export const costInsightsTranslationsModule = createFrontendModule({
  pluginId: 'app',
  extensions: [
    TranslationBlueprint.make({
      name: 'aws-cost-insights',
      params: { resource: costInsightsTranslations as any },
    }),
  ],
});
