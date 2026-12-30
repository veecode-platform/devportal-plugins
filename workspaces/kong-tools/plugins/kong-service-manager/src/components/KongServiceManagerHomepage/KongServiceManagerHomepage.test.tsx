import { EntityProvider } from '@backstage/plugin-catalog-react';
import { permissionApiRef } from '@backstage/plugin-permission-react';
import {
  MockPermissionApi,
  renderInTestApp,
  TestApiProvider,
} from '@backstage/test-utils';
import { screen, waitFor } from '@testing-library/react';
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

const capabilities = (available: boolean) => ({
  helm: { available, path: 'helm' },
  editInCode: false,
  adapters: [],
});

async function renderHomepage(getPromotionCapabilities: jest.Mock) {
  const api = {
    getServiceInfo: jest.fn().mockResolvedValue(service),
    getPromotionCapabilities,
  };
  await renderInTestApp(
    <TestApiProvider
      apis={[
        [kongServiceManagerApiRef, api as any],
        [permissionApiRef, new MockPermissionApi()],
      ]}
    >
      <EntityProvider entity={entity}>
        <KongServiceManagerRoot />
      </EntityProvider>
    </TestApiProvider>,
  );
  await waitFor(() =>
    expect(getPromotionCapabilities).toHaveBeenCalledWith('default'),
  );
  await screen.findByText('my-kong-service');
}

describe('KongServiceManagerHomepage intro', () => {
  const base = /routes and the plugins that shape traffic/;
  const promotion = /promote a plugin to code/;

  it('mentions promotion to code when the backend can promote', async () => {
    await renderHomepage(jest.fn().mockResolvedValue(capabilities(true)));
    expect(screen.getByText(base)).toBeInTheDocument();
    expect(await screen.findByText(promotion)).toBeInTheDocument();
  });

  it('leaves promotion out when the backend cannot promote', async () => {
    await renderHomepage(jest.fn().mockResolvedValue(capabilities(false)));
    expect(screen.getByText(base)).toBeInTheDocument();
    expect(screen.queryByText(promotion)).not.toBeInTheDocument();
  });

  it('leaves promotion out, with no error on the screen, when the capabilities cannot be read', async () => {
    await renderHomepage(
      jest.fn().mockRejectedValue(new Error('capabilities not available')),
    );
    expect(screen.getByText(base)).toBeInTheDocument();
    expect(screen.queryByText(promotion)).not.toBeInTheDocument();
    expect(screen.queryByText(/capabilities not available/)).toBeNull();
  });
});
