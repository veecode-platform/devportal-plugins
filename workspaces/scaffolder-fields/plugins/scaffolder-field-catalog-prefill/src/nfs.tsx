import {
  createFrontendModule,
  createFrontendPlugin,
  type FrontendPlugin,
} from '@backstage/frontend-plugin-api';
import { TranslationBlueprint } from '@backstage/plugin-app-react';
import {
  FormFieldBlueprint,
  createFormField,
} from '@backstage/plugin-scaffolder-react/alpha';
import { catalogEntityPrefillTranslations } from './translations';

const catalogEntityPrefillField = FormFieldBlueprint.make({
  name: 'catalog-entity-prefill',
  params: {
    field: async () => {
      const { CatalogEntityPrefill } = await import(
        './components/CatalogEntityPrefill'
      );
      // O nome é o que os templates usam em `ui:field`; não muda.
      return createFormField({
        name: 'CatalogEntityPrefill',
        component: CatalogEntityPrefill,
      });
    },
  },
});

/** Campo CatalogEntityPrefill do scaffolder no front-end novo (NFS). */
const catalogEntityPrefillPlugin: FrontendPlugin = createFrontendPlugin({
  pluginId: 'scaffolder-field-catalog-prefill',
  extensions: [catalogEntityPrefillField],
});

export default catalogEntityPrefillPlugin;

/** Traduções: o app só aceita recursos de tradução vindos de um módulo do plugin `app`. */
export const catalogEntityPrefillTranslationsModule = createFrontendModule({
  pluginId: 'app',
  extensions: [
    TranslationBlueprint.make({
      name: 'scaffolder-field-catalog-prefill-translations',
      params: { resource: catalogEntityPrefillTranslations },
    }),
  ],
});
