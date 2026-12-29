import { Header, Page, TabbedLayout } from '@backstage/core-components';
import { configApiRef, useApi } from '@backstage/core-plugin-api';
import { AboutTab } from './AboutTab';
import { SupportTab } from './SupportTab';

export const DefaultAboutPage = () => {
  const supportItems = useApi(configApiRef).getOptionalConfigArray(
    'about.support.items',
  );

  return (
    <Page themeId="tool">
      <Header title="About" subtitle="" />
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
    </Page>
  );
};
