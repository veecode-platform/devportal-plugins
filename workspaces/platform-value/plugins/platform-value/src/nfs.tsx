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
    // A aba Adoption mostra a página Adoption Insights da Red Hat. No front-end novo não há Scalprum para buscá-la pelo
    // nome do módulo: é a configuração que a prende aqui (attachTo em page:adoption-insights, ver o README).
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
      noHeader: true, // as abas e cada aba trazem o próprio cabeçalho
      loader: async () => {
        const [{ PlatformValuePage }, { AdoptionNotAvailable }] =
          await Promise.all([
            import('./components/PlatformValuePage'),
            import('./components/AdoptionTab'),
          ]);
        if (!adoption) {
          return <PlatformValuePage adoption={<AdoptionNotAvailable />} />;
        }
        // A página presa traz o cabeçalho do front-end novo e o conteúdo, lado a lado; a aba dá a altura a um filho só.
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

/** Plugin platform-value no front-end novo (NFS). */
const platformValueNfsPlugin: FrontendPlugin = createFrontendPlugin({
  pluginId: 'platform-value',
  title: 'Adoption Insights',
  icon: <AssessmentIcon fontSize="inherit" />,
  extensions: [platformValueApi, platformValuePage],
  routes: { root: rootRouteRef },
});

export default platformValueNfsPlugin;

/** Traduções: o app só aceita recursos de tradução vindos de um módulo do plugin `app`. */
export const platformValueTranslationsModule = createFrontendModule({
  pluginId: 'app',
  extensions: [
    TranslationBlueprint.make({
      name: 'platform-value-translations',
      params: { resource: platformValueTranslations },
    }),
  ],
});
