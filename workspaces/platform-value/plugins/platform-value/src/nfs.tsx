import {
  ApiBlueprint,
  PageBlueprint,
  coreExtensionData,
  createExtensionInput,
  createFrontendModule,
  createFrontendPlugin,
  discoveryApiRef,
  fetchApiRef,
  type FrontendPlugin,
} from '@backstage/frontend-plugin-api';
import { TranslationBlueprint } from '@backstage/plugin-app-react';
import AssessmentIcon from '@material-ui/icons/AssessmentOutlined';
import { PlatformValueClient, platformValueApiRef } from './api';
import { rootRouteRef } from './routes';
import { platformValueTranslations } from './translations';

const platformValueApi = ApiBlueprint.make({
  params: defineParams =>
    defineParams({
      api: platformValueApiRef,
      deps: { discoveryApi: discoveryApiRef, fetchApi: fetchApiRef },
      factory: ({ discoveryApi, fetchApi }) =>
        new PlatformValueClient({ discoveryApi, fetchApi }),
    }),
});

const platformValuePage = PageBlueprint.makeWithOverrides({
  inputs: {
    // The Adoption tab shows the Adoption Insights page from Red Hat. The new frontend system has no Scalprum to find it by
    // module name: the configuration attaches it here (attachTo in page:adoption-insights, see the README).
    adoption: createExtensionInput([coreExtensionData.reactElement], {
      singleton: true,
      optional: true,
    }),
  },
  factory(originalFactory, { inputs }) {
    const adoption = inputs.adoption?.get(coreExtensionData.reactElement);
    return originalFactory({
      path: '/adoption-insights',
      title: 'Adoption Insights',
      icon: <AssessmentIcon fontSize="inherit" />,
      routeRef: rootRouteRef,
      noHeader: true, // the tabs, and each tab, bring their own header
      loader: async () => {
        const [{ PlatformValuePage }, { AdoptionNotAvailable }] =
          await Promise.all([
            import('./components/PlatformValuePage'),
            import('./components/AdoptionTab'),
          ]);
        if (!adoption) {
          return <PlatformValuePage adoption={<AdoptionNotAvailable />} />;
        }
        // The attached page brings the header of the new frontend system and the content, side by side; the tab gives its height to one child only.
        return (
          <PlatformValuePage
            adoption={
              <div style={{ display: 'flex', flexDirection: 'column' }}>
                {adoption}
              </div>
            }
          />
        );
      },
    });
  },
});

/** platform-value plugin on the new frontend system (NFS). */
const platformValueNfsPlugin: FrontendPlugin = createFrontendPlugin({
  pluginId: 'platform-value',
  title: 'Adoption Insights',
  icon: <AssessmentIcon fontSize="inherit" />,
  extensions: [platformValueApi, platformValuePage],
  routes: { root: rootRouteRef },
});

export default platformValueNfsPlugin;

/** Translations: the app accepts translation resources only from a module of the `app` plugin. */
export const platformValueTranslationsModule = createFrontendModule({
  pluginId: 'app',
  extensions: [
    TranslationBlueprint.make({
      name: 'platform-value-translations',
      params: { resource: platformValueTranslations },
    }),
  ],
});
