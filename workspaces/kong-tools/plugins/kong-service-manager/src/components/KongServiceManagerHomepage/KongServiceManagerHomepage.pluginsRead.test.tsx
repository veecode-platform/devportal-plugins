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

const service = {
  id: 'service-1',
  name: 'my-kong-service',
  enabled: true,
  protocol: 'http',
  host: 'my-service.example.org',
  port: 80,
};

describe('KongServiceManagerHomepage without kong.plugins.read', () => {
  const route = {
    id: 'route-1',
    name: 'my-route',
    protocols: ['http'],
    methods: ['GET'],
    paths: ['/orders'],
    hosts: null,
    service: { id: 'service-1' },
  };

  async function renderWithoutPluginsRead() {
    const api = {
      getServiceInfo: jest.fn().mockResolvedValue(service),
      getPromotionCapabilities: jest.fn().mockRejectedValue(new Error('403')),
      getServiceAssociatedPlugins: jest.fn().mockRejectedValue(new Error('403')),
      getRouteAssociatedPlugins: jest.fn().mockRejectedValue(new Error('403')),
      getAvailablePlugins: jest.fn().mockRejectedValue(new Error('403')),
      getInstances: jest.fn().mockResolvedValue([]),
      getRoutesFromService: jest
        .fn()
        .mockResolvedValue({ data: [route], next: null }),
    };
    await renderInTestApp(
      <TestApiProvider
        apis={[
          [kongServiceManagerApiRef, api as any],
          [
            permissionApiRef,
            new MockPermissionApi(({ permission }) =>
              permission.name === 'kong.plugins.read'
                ? AuthorizeResult.DENY
                : AuthorizeResult.ALLOW,
            ),
          ],
        ]}
      >
        <EntityProvider entity={entity}>
          <KongServiceManagerRoot />
        </EntityProvider>
      </TestApiProvider>,
    );
    await screen.findByText('my-kong-service', {}, { timeout: 4000 });
    return api;
  }

  it('names the missing permission on the Plugins tab and requests no plugin', async () => {
    const api = await renderWithoutPluginsRead();
    fireEvent.click(screen.getByRole('tab', { name: 'Plugins' }));
    expect(await screen.findByText(/kong\.plugins\.read/, {}, { timeout: 4000 })).toBeInTheDocument();
    expect(screen.queryByText(/403/)).not.toBeInTheDocument();
    expect(api.getAvailablePlugins).not.toHaveBeenCalled();
    expect(api.getServiceAssociatedPlugins).not.toHaveBeenCalled();
  });

  it('keeps the routes and names the missing permission in the plugins of a route', async () => {
    const api = await renderWithoutPluginsRead();
    fireEvent.click(screen.getByRole('tab', { name: 'Routes' }));
    expect(await screen.findByText('my-route')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /manage plugins/i }));
    expect(await screen.findByText(/kong\.plugins\.read/, {}, { timeout: 4000 })).toBeInTheDocument();
    expect(screen.queryByText(/403/)).not.toBeInTheDocument();
    expect(api.getRouteAssociatedPlugins).not.toHaveBeenCalled();
  });
});
