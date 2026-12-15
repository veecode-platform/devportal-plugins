import { screen } from '@testing-library/react';
import { translationApiRef } from '@backstage/core-plugin-api/alpha';
import {
  mockApis,
  renderInTestApp,
  TestApiProvider,
} from '@backstage/test-utils';
import { permissionApiRef } from '@backstage/plugin-permission-react';
import { platformValueApiRef } from '../../api';
import { denyingPermissions, mockPlatformValueApi } from './testHelpers';
import { ValueTab } from './ValueTab';

// Kept apart from the allowed cases and from ValueTabLoading.test.tsx:
// usePermission caches its answer per permission across renders, so another
// answer in the same file would leak into this one.
describe('ValueTab without the permission', () => {
  it('asks for the permission and reads no values', async () => {
    const api = mockPlatformValueApi();
    await renderInTestApp(
      <TestApiProvider
        apis={[
          [translationApiRef, mockApis.translation()],
          [platformValueApiRef, api],
          [permissionApiRef, denyingPermissions()],
        ]}
      >
        <ValueTab />
      </TestApiProvider>,
    );

    expect(await screen.findByText('Permission required')).toBeInTheDocument();
    expect(screen.getByText(/platform-value\.read/)).toBeInTheDocument();
    expect(api.getOverview).not.toHaveBeenCalled();
  });
});
