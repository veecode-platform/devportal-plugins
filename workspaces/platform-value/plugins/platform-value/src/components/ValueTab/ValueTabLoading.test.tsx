import { screen } from '@testing-library/react';
import { translationApiRef } from '@backstage/core-plugin-api/alpha';
import {
  mockApis,
  renderInTestApp,
  TestApiProvider,
} from '@backstage/test-utils';
import {
  permissionApiRef,
  type PermissionApi,
} from '@backstage/plugin-permission-react';
import { platformValueApiRef } from '../../api';
import { mockPlatformValueApi } from './testHelpers';
import { ValueTab } from './ValueTab';

// Kept in its own file: usePermission caches the first answer per permission
// across renders, so a denial or an allowed answer elsewhere would replace the
// pending check this test needs.
describe('ValueTab while the permission is checked', () => {
  it('shows a progress bar and reads no values until the answer arrives', async () => {
    const api = mockPlatformValueApi();
    const pendingPermissions = {
      authorize: () => new Promise(() => {}),
    } as unknown as PermissionApi;
    await renderInTestApp(
      <TestApiProvider
        apis={[
          [translationApiRef, mockApis.translation()],
          [platformValueApiRef, api],
          [permissionApiRef, pendingPermissions],
        ]}
      >
        <ValueTab />
      </TestApiProvider>,
    );

    expect(await screen.findByRole('progressbar')).toBeInTheDocument();
    expect(screen.queryByText('Permission required')).not.toBeInTheDocument();
    expect(api.getOverview).not.toHaveBeenCalled();
  });
});
