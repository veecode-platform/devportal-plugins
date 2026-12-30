import {
  createApiFactory,
  createPlugin,
  createRoutableExtension,
  discoveryApiRef,
  fetchApiRef,
} from '@backstage/core-plugin-api';
import { kongServiceManagerApiRef, KongServiceManagerClient } from './api';
import { rootRouteRef } from './routes';
import { configureMuiClassNames } from './muiClassNameSetup';

// Must run before any MUI component module evaluates (see muiClassNameSetup.ts).
configureMuiClassNames();

export const kongServiceManagerPlugin = createPlugin({
  id: 'kong-service-manager',
  routes: {
    root: rootRouteRef,
  },
  apis: [
    createApiFactory({
      api: kongServiceManagerApiRef,
      deps: {
        discoveryApi: discoveryApiRef,
        fetchApi: fetchApiRef,
      },
      factory: ({ discoveryApi, fetchApi }) =>
        new KongServiceManagerClient({ discoveryApi, fetchApi }),
    }),
  ],
});

export const KongServiceManagerContent = kongServiceManagerPlugin.provide(
  createRoutableExtension({
    name: 'KongServiceManagerContent',
    component: () =>
      import('./components/KongServiceManagerHomepage/KongServiceManagerRoot').then(
        m => m.KongServiceManagerRoot,
      ),
    mountPoint: rootRouteRef,
  }),
);

/**
 * Translation resource and ref of the kong-service-manager plugin (English
 * default, `pt` and `pt-BR` lazily loaded). The hosting app registers the
 * resource via its own `__experimentalTranslations.resources`, or both names in
 * the `translationResources` entry of a dynamic plugin.
 *
 * @public
 */
export {
  kongServiceManagerTranslationRef,
  kongServiceManagerTranslations,
} from './translations';
