import {
  ApiBlueprint,
  createFrontendModule,
  createFrontendPlugin,
  discoveryApiRef,
  fetchApiRef,
} from '@backstage/frontend-plugin-api';
import { GlobalHeaderComponentBlueprint } from '@red-hat-developer-hub/backstage-plugin-global-header';
import { TranslationBlueprint } from '@backstage/plugin-app-react';
import { pendingChangesApiRef, PendingChangesClient } from './api';
import { pendingChangesTranslations } from './translations';

// Front-end novo (NFS). Equivalências da fiação antiga (índice de 21/10):
//   API pendingChangesApiRef (createApiFactory)                  -> ApiBlueprint
//   mountPoint global.header/component PendingChangesButton,
//   priority 55, props.pollingIntervalMs 30000                     -> GlobalHeaderComponentBlueprint (priority 55)
// A skill rhdh-plugin-nfs-migration manda usar GlobalHeaderMenuItemBlueprint de ./alpha; esse é o de item
// de menu suspenso. Item da barra do cabeçalho é o GlobalHeaderComponentBlueprint da raiz do pacote 3.2.1.

const pendingChangesApi = ApiBlueprint.make({
  params: defineParams =>
    defineParams({
      api: pendingChangesApiRef,
      deps: { discoveryApi: discoveryApiRef, fetchApi: fetchApiRef },
      factory: ({ discoveryApi, fetchApi }) =>
        new PendingChangesClient({ discoveryApi, fetchApi }),
    }),
});

const pendingChangesHeaderButton = GlobalHeaderComponentBlueprint.make({
  name: 'pending-changes',
  params: {
    priority: 55,
    loader: () =>
      import('./components/PendingChangesButton/PendingChangesButton').then(
        m => (props: Record<string, unknown>) =>
          <m.PendingChangesButton pollingIntervalMs={30000} {...props} />,
      ),
  },
});

/**
 * Texts of the button, as a module of the app plugin: the app ignores
 * translations that come from any other plugin.
 */
export const pendingChangesTranslationsModule = createFrontendModule({
  pluginId: 'app',
  extensions: [
    TranslationBlueprint.make({
      name: 'pending-changes-translations',
      params: { resource: pendingChangesTranslations },
    }),
  ],
});

/** Botão de mudanças pendentes do Marketplace no front-end novo (NFS). */
export default createFrontendPlugin({
  pluginId: 'pending-changes',
  extensions: [pendingChangesApi, pendingChangesHeaderButton],
});
