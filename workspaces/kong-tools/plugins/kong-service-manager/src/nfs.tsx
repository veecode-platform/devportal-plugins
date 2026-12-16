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

// Mesmo cuidado do plugin antigo: antes de qualquer módulo do MUI ser avaliado.
configureMuiClassNames();

// Front-end novo (NFS). Equivalências da fiação antiga (dynamicPlugins do values):
//   API kongServiceManagerApiRef                                   -> ApiBlueprint
//   entityTabs /kong "Kong" (entity.page.kong) + mountPoint entity.page.kong/cards
//     KongServiceManagerContent, if hasAnnotation kong-manager/service-name,
//     layout gridColumn 1 / -1                                     -> EntityContentBlueprint (path kong, título Kong)
//   traduções (registradas pelo app hospedeiro)                    -> TranslationBlueprint num módulo do app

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

/** Kong Service Manager no front-end novo (NFS). */
// Tipo explícito: o core-plugin-api traz outra cópia do frontend-plugin-api (TS2742).
const kongServiceManagerPlugin: FrontendPlugin = createFrontendPlugin({
  pluginId: 'kong-service-manager',
  extensions: [kongApi, kongContent],
});

export default kongServiceManagerPlugin;

/** Traduções do Kong (pt-BR), registradas no app (pluginId app). */
export const kongServiceManagerTranslationsModule = createFrontendModule({
  pluginId: 'app',
  extensions: [
    TranslationBlueprint.make({
      name: 'kong-service-manager',
      params: { resource: kongServiceManagerTranslations as any },
    }),
  ],
});
