import { TabbedLayout } from '@backstage/core-components';
import { configApiRef, useApi } from '@backstage/core-plugin-api';
import { AboutTab } from '../DefaultAboutPage/AboutTab';
import { SupportTab } from '../DefaultAboutPage/SupportTab';

/** Conteúdo da página About para o front-end novo: sem o Page/Header, que o PageLayout do NFS já desenha. */
export const NfsAboutPage = () => {
  const supportItems = useApi(configApiRef).getOptionalConfigArray(
    'about.support.items',
  );

  return (
    <TabbedLayout>
      <TabbedLayout.Route path="/" title="Info">
        <AboutTab />
      </TabbedLayout.Route>
      {supportItems?.length !== 0 && (
        <TabbedLayout.Route path="/support" title="Support">
          <SupportTab />
        </TabbedLayout.Route>
      )}
    </TabbedLayout>
  );
};
