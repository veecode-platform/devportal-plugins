import { EntityProvider } from '@backstage/plugin-catalog-react';
import { permissionApiRef } from '@backstage/plugin-permission-react';
import {
  MockPermissionApi,
  renderInTestApp,
  TestApiProvider,
} from '@backstage/test-utils';
import { AuthorizeResult } from '@backstage/plugin-permission-common';
import { fireEvent, screen } from '@testing-library/react';
import { kongServiceManagerApiRef } from '../../api';
import { mockUseTranslation } from '../../test-utils/mockTranslations';
import { KongServiceManagerRoot } from './KongServiceManagerRoot';

jest.mock('../../hooks/useTranslation', () => ({
  useTranslation: mockUseTranslation,
}));

const entity = {
  apiVersion: 'backstage.io/v1alpha1',
  kind: 'Component',
  metadata: {
    name: 'my-service',
    annotations: {
      'kong-manager/service-name': 'my-kong-service',
      'kong-manager/instance': 'default',
    },
  },
};

describe('KongServiceManagerHomepage for a person without any Kong permission', () => {
  it('shows one message per tab, with the permission it lacks, and requests nothing', async () => {
    const refused = () =>
      jest.fn().mockRejectedValue(new Error('403 Forbidden NotAllowedError'));
    const api = {
      getServiceInfo: refused(),
      getPromotionCapabilities: refused(),
      getServiceAssociatedPlugins: refused(),
      getAvailablePlugins: refused(),
      getInstances: refused(),
      getRoutesFromService: refused(),
    };
    await renderInTestApp(
      <TestApiProvider
        apis={[
          [kongServiceManagerApiRef, api as any],
          [permissionApiRef, new MockPermissionApi(() => AuthorizeResult.DENY)],
        ]}
      >
        <EntityProvider entity={entity}>
          <KongServiceManagerRoot />
        </EntityProvider>
      </TestApiProvider>,
    );

    for (const [tab, permission] of [
      ['Service', 'kong.service.read'],
      ['Plugins', 'kong.plugins.read'],
      ['Routes', 'kong.routes.read'],
    ]) {
      fireEvent.click(screen.getByRole('tab', { name: tab }));
      const alerts = await screen.findAllByRole('alert', {}, { timeout: 4000 });
      expect(alerts).toHaveLength(1);
      expect(alerts[0]).toHaveTextContent(permission);
    }
    expect(screen.queryByText(/403|NotAllowedError/)).not.toBeInTheDocument();
    expect(api.getServiceInfo).not.toHaveBeenCalled();
    expect(api.getRoutesFromService).not.toHaveBeenCalled();
  });
});
