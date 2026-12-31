import {
  ApiBlueprint,
  PageBlueprint,
  createFrontendPlugin,
  discoveryApiRef,
  identityApiRef,
} from '@backstage/frontend-plugin-api';
import InfoOutlined from '@mui/icons-material/InfoOutlined';
import { rootRouteRef } from './routes';
import { AboutClient, aboutApiRef } from './api';

const aboutApi = ApiBlueprint.make({
  params: defineParams =>
    defineParams({
      api: aboutApiRef,
      deps: { discoveryApi: discoveryApiRef, identityApi: identityApiRef },
      factory: ({ discoveryApi, identityApi }) =>
        new AboutClient({ discoveryApi, identityApi }),
    }),
});

const aboutPage = PageBlueprint.make({
  params: {
    path: '/about',
    title: 'About',
    icon: <InfoOutlined fontSize="inherit" />,
    routeRef: rootRouteRef,
    loader: () =>
      import('./components/NfsAboutPage').then(m => <m.NfsAboutPage />),
  },
});

/** About plugin on the new frontend system (NFS). */
export default createFrontendPlugin({
  pluginId: 'about',
  title: 'About',
  icon: <InfoOutlined fontSize="inherit" />,
  extensions: [aboutApi, aboutPage],
  routes: { root: rootRouteRef },
});
