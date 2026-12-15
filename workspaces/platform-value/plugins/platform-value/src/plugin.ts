import {
  createPlugin,
  createRoutableExtension,
} from '@backstage/core-plugin-api';

import { rootRouteRef } from './routes';

export const platformValuePlugin = createPlugin({
  id: 'platform-value',
  routes: {
    root: rootRouteRef,
  },
});

export const PlatformValuePage = platformValuePlugin.provide(
  createRoutableExtension({
    name: 'PlatformValuePage',
    component: () =>
      import('./components/PlatformValuePage').then(m => m.PlatformValuePage),
    mountPoint: rootRouteRef,
  }),
);
