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

// New frontend system (NFS). Where each part of the old wiring went (app-config.dynamic.yaml):
//   dynamicRoutes "/" VeecodeHomepagePage      -> PageBlueprint (path "/")
//   API visitsApiRef (createApiFactory)          -> ApiBlueprint
//   mountPoint application/listener VisitListener -> AppRootElementBlueprint
//   translationResources homepageTranslations    -> TranslationBlueprint in a module of the app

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

/** VeeCode home page plugin on the new frontend system (NFS). */
const veecodeHomepageNfsPlugin = createFrontendPlugin({
  pluginId: 'veecode-homepage',
  title: 'Home',
  icon: <HomeIcon fontSize="inherit" />,
  extensions: [visitsApi, homePage, visitListener],
  routes: { root: rootRouteRef },
});

export default veecodeHomepageNfsPlugin;

/**
 * Translations of the home page, registered in the app (pluginId app): the translations input of the app is internal and drops
 * translations from any other plugin. The dynamic portal reads only the default export of each exposed module, so this module
 * reaches it through the second module of the package, `./translations` (src/translationsModule.ts), as its default export.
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
