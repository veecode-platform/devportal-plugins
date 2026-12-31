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

// New frontend system (NFS). Where each part of the old wiring went:
//   API pendingChangesApiRef (createApiFactory)                  -> ApiBlueprint
//   mountPoint global.header/component PendingChangesButton,
//   priority 55, props.pollingIntervalMs 30000                     -> GlobalHeaderComponentBlueprint (priority 55)
// The rhdh-plugin-nfs-migration skill says to use GlobalHeaderMenuItemBlueprint from ./alpha; that one is for items of a
// dropdown menu. An item of the header bar uses GlobalHeaderComponentBlueprint, from the root of package 3.2.1.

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

/** Pending-changes button of the Marketplace on the new frontend system (NFS). */
export default createFrontendPlugin({
  pluginId: 'pending-changes',
  extensions: [pendingChangesApi, pendingChangesHeaderButton],
});
