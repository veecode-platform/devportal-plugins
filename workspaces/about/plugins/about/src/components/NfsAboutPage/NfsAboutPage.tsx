import { TabbedLayout } from '@backstage/core-components';
import { AboutTab } from '../DefaultAboutPage/AboutTab';
import { SupportTab } from '../DefaultAboutPage/SupportTab';

/** Conteúdo da página About para o front-end novo: sem o Page/Header, que o PageLayout do NFS já desenha. */
export const NfsAboutPage = () => (
  <TabbedLayout>
    <TabbedLayout.Route path="/" title="Info">
      <AboutTab />
    </TabbedLayout.Route>
    <TabbedLayout.Route path="/support" title="Support">
      <SupportTab />
    </TabbedLayout.Route>
  </TabbedLayout>
);
