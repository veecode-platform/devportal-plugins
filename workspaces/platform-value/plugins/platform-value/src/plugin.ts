import {
  createApiFactory,
  createPlugin,
  createRoutableExtension,
  discoveryApiRef,
  fetchApiRef,
} from '@backstage/core-plugin-api';

import { platformValueApiRef, PlatformValueClient } from './api';
import { rootRouteRef } from './routes';

export const platformValuePlugin = createPlugin({
  id: 'platform-value',
  routes: {
    root: rootRouteRef,
  },
  apis: [
    createApiFactory({
      api: platformValueApiRef,
      deps: { discoveryApi: discoveryApiRef, fetchApi: fetchApiRef },
      factory: ({ discoveryApi, fetchApi }) =>
        new PlatformValueClient({ discoveryApi, fetchApi }),
    }),
  ],
});

export const PlatformValuePage = platformValuePlugin.provide(
  createRoutableExtension({
    name: 'PlatformValuePage',
    component: () =>
      import('./components/PlatformValuePage').then(m => m.PlatformValuePage),
    mountPoint: rootRouteRef,
  }),
);
