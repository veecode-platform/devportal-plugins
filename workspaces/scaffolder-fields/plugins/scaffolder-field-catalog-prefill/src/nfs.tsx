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
      // Templates use this name in `ui:field`; it does not change.
      return createFormField({
        name: 'CatalogEntityPrefill',
        component: CatalogEntityPrefill,
      });
    },
  },
});

/** CatalogEntityPrefill scaffolder field on the new frontend system (NFS). */
const catalogEntityPrefillPlugin: FrontendPlugin = createFrontendPlugin({
  pluginId: 'scaffolder-field-catalog-prefill',
  extensions: [catalogEntityPrefillField],
});

export default catalogEntityPrefillPlugin;

/** Translations: the app accepts translation resources only from a module of the `app` plugin. */
export const catalogEntityPrefillTranslationsModule = createFrontendModule({
  pluginId: 'app',
  extensions: [
    TranslationBlueprint.make({
      name: 'scaffolder-field-catalog-prefill-translations',
      params: { resource: catalogEntityPrefillTranslations },
    }),
  ],
});
