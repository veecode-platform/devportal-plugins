import {
  ApiBlueprint,
  createFrontendModule,
  createFrontendPlugin,
  type FrontendPlugin,
  discoveryApiRef,
  fetchApiRef,
} from '@backstage/frontend-plugin-api';
import { TranslationBlueprint } from '@backstage/plugin-app-react';
import { EntityContentBlueprint } from '@backstage/plugin-catalog-react/alpha';
import { isKongServiceManagerAvailable } from '@veecode-platform/backstage-plugin-kong-service-manager-common';
import { kongServiceManagerApiRef, KongServiceManagerClient } from './api';
import { configureMuiClassNames } from './muiClassNameSetup';
import { kongServiceManagerTranslations } from './translations';

// As in the old plugin: before any MUI module is evaluated.
configureMuiClassNames();

// New frontend system (NFS). Where each part of the old wiring went (dynamicPlugins in the values):
//   API kongServiceManagerApiRef                                   -> ApiBlueprint
//   entityTabs /kong "Kong" (entity.page.kong) + mountPoint entity.page.kong/cards
//     KongServiceManagerContent, if hasAnnotation kong-manager/service-name,
//     layout gridColumn 1 / -1                                     -> EntityContentBlueprint (path kong, title Kong)
//   translations (registered by the host app)                      -> TranslationBlueprint in a module of the app

const kongApi = ApiBlueprint.make({
  params: defineParams =>
    defineParams({
      api: kongServiceManagerApiRef,
      deps: { discoveryApi: discoveryApiRef, fetchApi: fetchApiRef },
      factory: ({ discoveryApi, fetchApi }) =>
        new KongServiceManagerClient({ discoveryApi, fetchApi }),
    }),
});

const kongContent = EntityContentBlueprint.make({
  name: 'kong',
  params: {
    path: 'kong',
    title: 'Kong',
    filter: isKongServiceManagerAvailable,
    loader: () =>
      import('./components/KongServiceManagerHomepage/KongServiceManagerRoot').then(
        m => <m.KongServiceManagerRoot />,
      ),
  },
});

/** Kong Service Manager on the new frontend system (NFS). */
// Explicit type: core-plugin-api brings another copy of frontend-plugin-api (TS2742).
const kongServiceManagerPlugin: FrontendPlugin = createFrontendPlugin({
  pluginId: 'kong-service-manager',
  extensions: [kongApi, kongContent],
});

export default kongServiceManagerPlugin;

/** Translations of Kong (pt-BR), registered in the app (pluginId app). */
export const kongServiceManagerTranslationsModule = createFrontendModule({
  pluginId: 'app',
  extensions: [
    TranslationBlueprint.make({
      name: 'kong-service-manager',
      params: { resource: kongServiceManagerTranslations as any },
    }),
  ],
});
