import { TabbedLayout } from '@backstage/core-components';
import { configApiRef, useApi } from '@backstage/core-plugin-api';
import { AboutTab } from '../DefaultAboutPage/AboutTab';
import { SupportTab } from '../DefaultAboutPage/SupportTab';

/** Content of the About page for the new frontend system: no Page/Header, because PageLayout already draws them. */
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
