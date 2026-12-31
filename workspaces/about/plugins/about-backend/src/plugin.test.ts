import {
  coreServices,
  createServiceFactory,
  type PermissionsRegistryService,
} from '@backstage/backend-plugin-api';
import { startTestBackend } from '@backstage/backend-test-utils';
import aboutPlugin from './index';

describe('aboutPlugin', () => {
  it('registers the permission of the host fields', async () => {
    const permissionsRegistry = { addPermissions: jest.fn() };

    await startTestBackend({
      features: [
        aboutPlugin,
        createServiceFactory({
          service: coreServices.permissionsRegistry,
          deps: {},
          factory: () =>
            permissionsRegistry as unknown as PermissionsRegistryService,
        }),
      ],
    });

    expect(permissionsRegistry.addPermissions).toHaveBeenCalledWith([
      expect.objectContaining({
        name: 'about.host.read',
        attributes: { action: 'read' },
      }),
    ]);
  });
});
