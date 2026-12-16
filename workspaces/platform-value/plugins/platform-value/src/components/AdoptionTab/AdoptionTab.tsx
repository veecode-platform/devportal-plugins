import { Component, ReactNode, useEffect, useState } from 'react';
import {
  Content,
  EmptyState,
  Page,
  Progress,
} from '@backstage/core-components';
import { ScalprumComponent } from '@scalprum/react-core';
import { useValueTranslation } from '../../translations';

/**
 * Where Red Hat's Adoption Insights exposes its page. The portal must keep the
 * Adoption Insights route registered (at any path, without a menu item):
 * Backstage refuses to render a routable page whose route it never saw.
 */
export const ADOPTION_INSIGHTS_PAGE = {
  scope: 'red-hat-developer-hub.backstage-plugin-adoption-insights',
  module: 'PluginRoot',
  importName: 'AdoptionInsightsPage',
} as const;

const ADOPTION_LOAD_TIMEOUT_MS = 20 * 1000;

export const AdoptionNotAvailable = () => {
  const t = useValueTranslation();
  return (
    <Page themeId="home">
      <Content>
        <EmptyState
          missing="info"
          title={t('adoptionNotAvailable.title')}
          description={t('adoptionNotAvailable.text')}
        />
      </Content>
    </Page>
  );
};

/**
 * The fallback while Scalprum has no component. Scalprum leaves the component
 * unset both while the module loads and when it loads without the page export,
 * so this waits a fixed time and then says the page is not available. Scalprum
 * replaces this element when the page arrives, so a late page still shows.
 */
const LoadingOrMissing = () => {
  const [timedOut, setTimedOut] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setTimedOut(true), ADOPTION_LOAD_TIMEOUT_MS);
    return () => clearTimeout(timer);
  }, []);
  return timedOut ? <AdoptionNotAvailable /> : <Progress />;
};

class AdoptionInsightsBoundary extends Component<
  { children: ReactNode },
  { failed: boolean }
> {
  static getDerivedStateFromError() {
    return { failed: true };
  }

  state = { failed: false };

  render() {
    return this.state.failed ? <AdoptionNotAvailable /> : this.props.children;
  }
}

export const AdoptionTab = () => (
  <AdoptionInsightsBoundary>
    <ScalprumComponent
      {...ADOPTION_INSIGHTS_PAGE}
      fallback={<LoadingOrMissing />}
      ErrorComponent={<AdoptionNotAvailable />}
    />
  </AdoptionInsightsBoundary>
);
