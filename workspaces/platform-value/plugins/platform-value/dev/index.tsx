import { createDevApp } from '@backstage/dev-utils';
import { platformValuePlugin, PlatformValuePage } from '../src/plugin';

createDevApp()
  .registerPlugin(platformValuePlugin)
  .addPage({
    element: <PlatformValuePage />,
    title: 'Root Page',
    path: '/platform-value',
  })
  .render();
