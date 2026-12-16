import {
  createFrontendPlugin,
  type FrontendPlugin,
} from '@backstage/frontend-plugin-api';
import { makeFieldSchema } from '@backstage/plugin-scaffolder-react';
import {
  FormFieldBlueprint,
  createFormField,
} from '@backstage/plugin-scaffolder-react/alpha';

const kongInstancePickerField = FormFieldBlueprint.make({
  name: 'kong-instance-picker',
  params: {
    field: async () => {
      const { default: KongInstancePicker } = await import(
        './components/KongInstancePicker/KongInstancePicker'
      );
      // O nome é o que os templates usam em `ui:field`; não muda.
      return createFormField({
        name: 'KongInstancePicker',
        component: KongInstancePicker,
        schema: makeFieldSchema({ output: z => z.string() }),
      });
    },
  },
});

/** Campo KongInstancePicker do scaffolder no front-end novo (NFS). */
const kongFieldExtensionsPlugin: FrontendPlugin = createFrontendPlugin({
  pluginId: 'scaffolder-field-extensions-kong',
  extensions: [kongInstancePickerField],
});

export default kongFieldExtensionsPlugin;
