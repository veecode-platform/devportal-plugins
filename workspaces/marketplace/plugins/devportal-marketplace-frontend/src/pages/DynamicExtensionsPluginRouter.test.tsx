/*
 * Copyright The Backstage Authors
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *     http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

import { renderInTestApp, TestApiProvider } from '@backstage/test-utils';
import { screen, waitFor } from '@testing-library/react';

import { dynamicPluginsInfoApiRef, extensionsApiRef } from '../api';
import { queryClient } from '../queryclient';
import { rootRouteRef } from '../routes';
import { DynamicExtensionsPluginRouter } from './DynamicExtensionsPluginRouter';

jest.mock('../components/ExtensionsCatalogContent', () => ({
  ExtensionsCatalogContent: () => null,
}));

const renderMarketplace = (listLoadedPlugins: jest.Mock) =>
  renderInTestApp(
    <TestApiProvider
      apis={[
        [dynamicPluginsInfoApiRef, { listLoadedPlugins }],
        [extensionsApiRef, {}],
      ]}
    >
      <DynamicExtensionsPluginRouter />
    </TestApiProvider>,
    { mountedRoutes: { '/': rootRouteRef } },
  );

describe('DynamicExtensionsPluginRouter', () => {
  beforeEach(() => {
    queryClient.clear();
    queryClient.setDefaultOptions({ queries: { retry: false } });
  });

  it('counts the installed packages in the tab', async () => {
    await renderMarketplace(jest.fn().mockResolvedValue([{ name: 'a' }]));

    expect(
      await screen.findByText('Installed packages (1)'),
    ).toBeInTheDocument();
  });

  it('shows no count when the loaded plugins cannot be read', async () => {
    const listLoadedPlugins = jest
      .fn()
      .mockRejectedValue(new Error('Not allowed'));
    await renderMarketplace(listLoadedPlugins);

    await waitFor(() =>
      expect(
        queryClient.getQueryState(['installedPackagesCount'])?.status,
      ).toBe('error'),
    );
    expect(screen.getByText('Installed packages')).toBeInTheDocument();
    expect(screen.queryByText('Installed packages (0)')).toBeNull();
  });
});
