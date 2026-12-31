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
      // Templates use this name in `ui:field`; it does not change.
      return createFormField({
        name: 'KongInstancePicker',
        component: KongInstancePicker,
        schema: makeFieldSchema({ output: z => z.string() }),
      });
    },
  },
});

/** KongInstancePicker scaffolder field on the new frontend system (NFS). */
const kongFieldExtensionsPlugin: FrontendPlugin = createFrontendPlugin({
  pluginId: 'scaffolder-field-extensions-kong',
  extensions: [kongInstancePickerField],
});

export default kongFieldExtensionsPlugin;
