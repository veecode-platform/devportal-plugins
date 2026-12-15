import { createDevApp } from '@backstage/dev-utils';
import { platformValuePlugin, PlatformValuePage } from '../src/plugin';

createDevApp()
  .registerPlugin(platformValuePlugin)
  .addPage({
    element: <PlatformValuePage />,
    title: 'Adoption Insights',
    path: '/adoption-insights',
  })
  .render();
