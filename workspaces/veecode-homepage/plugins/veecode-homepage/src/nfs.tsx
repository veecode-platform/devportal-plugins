import {
  ApiBlueprint,
  AppRootElementBlueprint,
  PageBlueprint,
  createFrontendModule,
  createFrontendPlugin,
  identityApiRef,
  storageApiRef,
} from '@backstage/frontend-plugin-api';
import { TranslationBlueprint } from '@backstage/plugin-app-react';
import {
  VisitListener,
  VisitsStorageApi,
  visitsApiRef,
} from '@backstage/plugin-home';
import HomeIcon from '@mui/icons-material/Home';
import { ensureRandomUuid } from './randomUuidFallback';
import { rootRouteRef } from './routes';
import { homepageTranslations } from './translations';

ensureRandomUuid();

// Front-end novo (NFS). Equivalências da fiação antiga (app-config.dynamic.yaml):
//   dynamicRoutes "/" VeecodeHomepagePage      -> PageBlueprint (path "/")
//   API visitsApiRef (createApiFactory)          -> ApiBlueprint
//   mountPoint application/listener VisitListener -> AppRootElementBlueprint
//   translationResources homepageTranslations    -> TranslationBlueprint num módulo do app

const visitsApi = ApiBlueprint.make({
  name: 'visits',
  params: defineParams =>
    defineParams({
      api: visitsApiRef,
      deps: { storageApi: storageApiRef, identityApi: identityApiRef },
      factory: ({ storageApi, identityApi }) =>
        VisitsStorageApi.create({ storageApi, identityApi }),
    }),
});

const homePage = PageBlueprint.make({
  params: {
    path: '/',
    title: 'Home',
    icon: <HomeIcon fontSize="inherit" />,
    routeRef: rootRouteRef,
    loader: () =>
      import('./components/NfsVeeCodeHomePage').then(m => (
        <m.NfsVeeCodeHomePage />
      )),
  },
});

const visitListener = AppRootElementBlueprint.make({
  name: 'visit-listener',
  params: { element: <VisitListener /> },
});

/** Plugin da homepage VeeCode no front-end novo (NFS). */
const veecodeHomepageNfsPlugin = createFrontendPlugin({
  pluginId: 'veecode-homepage',
  title: 'Home',
  icon: <HomeIcon fontSize="inherit" />,
  extensions: [visitsApi, homePage, visitListener],
  routes: { root: rootRouteRef },
});

export default veecodeHomepageNfsPlugin;

/**
 * Traduções da homepage, registradas no app (pluginId app): a entrada de traduções do app é interna e descarta
 * tradução vinda de outro plugin. O portal dinâmico só lê o default export de cada módulo exposto, então este módulo
 * chega a ele pelo segundo módulo do pacote, `./translations` (src/translationsModule.ts), que o exporta como default.
 */
export const veecodeHomepageTranslationsModule = createFrontendModule({
  pluginId: 'app',
  extensions: [
    TranslationBlueprint.make({
      name: 'veecode-homepage',
      params: { resource: homepageTranslations as any },
    }),
  ],
});
