import { Component, ReactNode } from 'react';
import {
  Content,
  EmptyState,
  Page,
  Progress,
} from '@backstage/core-components';
import { ScalprumComponent } from '@scalprum/react-core';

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

const NotAvailable = () => (
  <Page themeId="home">
    <Content>
      <EmptyState
        missing="info"
        title="Adoption Insights is not available"
        description="This tab shows the Adoption Insights page. Install and enable the Adoption Insights plugins, and keep their route registered, to see it here."
      />
    </Content>
  </Page>
);

class AdoptionInsightsBoundary extends Component<
  { children: ReactNode },
  { failed: boolean }
> {
  static getDerivedStateFromError() {
    return { failed: true };
  }

  state = { failed: false };

  render() {
    return this.state.failed ? <NotAvailable /> : this.props.children;
  }
}

export const AdoptionTab = () => (
  <AdoptionInsightsBoundary>
    <ScalprumComponent
      {...ADOPTION_INSIGHTS_PAGE}
      fallback={<Progress />}
      ErrorComponent={<NotAvailable />}
    />
  </AdoptionInsightsBoundary>
);
