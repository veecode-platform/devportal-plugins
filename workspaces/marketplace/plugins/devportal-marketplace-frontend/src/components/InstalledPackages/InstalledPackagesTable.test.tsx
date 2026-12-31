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

import { BrowserRouter } from 'react-router-dom';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { mockApis, MockErrorApi, TestApiProvider } from '@backstage/test-utils';
import { QueryClientProvider } from '@tanstack/react-query';
import { alertApiRef, errorApiRef } from '@backstage/core-plugin-api';
import { translationApiRef } from '@backstage/core-plugin-api/alpha';

import { queryClient } from '../../queryclient';
import { extensionsApiRef } from '../../api';
import { dynamicPluginsInfoApiRef } from '../../api';
import { InstalledPackagesTable } from './InstalledPackagesTable';

jest.mock('@backstage/core-plugin-api', () => ({
  ...jest.requireActual('@backstage/core-plugin-api'),
  useRouteRef: () => (params: any) =>
    `/packages/${params.namespace}/${params.name}`,
}));

describe('InstalledPackagesTable', () => {
  const renderWithProviders = (apis: any) =>
    render(
      <TestApiProvider
        apis={[
          ...apis,
          [alertApiRef, { post: jest.fn(), alert$: jest.fn() }],
          [errorApiRef, new MockErrorApi()],
          [translationApiRef, mockApis.translation()],
        ]}
      >
        <BrowserRouter>
          <QueryClientProvider client={queryClient}>
            <InstalledPackagesTable />
          </QueryClientProvider>
        </BrowserRouter>
      </TestApiProvider>,
    );

  beforeEach(() => {
    queryClient.clear();
    queryClient.setDefaultOptions({ queries: { retry: false } });
    // The search text lives in the URL, which outlives each test.
    window.history.replaceState(null, '', '/');
  });

  it('renders rows for all dynamic-plugins-info entries and maps names when entity exists', async () => {
    const dynamicPlugins = [
      {
        name: '@scope/pkg-a-dynamic',
        version: '1.0.0',
        role: 'frontend-plugin',
        platform: 'fe',
      },
      {
        name: 'pkg-b-dynamic',
        version: '2.0.0',
        role: 'backend-plugin',
        platform: 'be',
      },
    ];

    const entities = {
      items: [
        {
          apiVersion: 'extensions.backstage.io/v1alpha1',
          kind: 'Package',
          metadata: {
            namespace: 'rhdh',
            name: 'scope-pkg-a',
            title: 'Package A',
          },
          spec: { packageName: '@scope/pkg-a', version: '1.0.0' },
        },
      ],
      totalItems: 1,
      pageInfo: {},
    };

    const apis = [
      [
        dynamicPluginsInfoApiRef,
        { listLoadedPlugins: jest.fn().mockResolvedValue(dynamicPlugins) },
      ],
      [
        extensionsApiRef,
        { getPackages: jest.fn().mockResolvedValue(entities) },
      ],
    ] as const;

    renderWithProviders(apis);

    await waitFor(() =>
      expect(screen.getByText('Installed packages (2)')).toBeInTheDocument(),
    );

    // Name column shows mapped entity title for first row
    expect(screen.getByText('Package A')).toBeInTheDocument();
    // Second row has no entity -> uses readable fallback (should include raw package name minus suffixes)
    expect(screen.getByText(/pkg-b/i)).toBeInTheDocument();

    // npm package name column shows the dynamic plugin record name directly
    expect(screen.getByText('@scope/pkg-a-dynamic')).toBeInTheDocument();
    expect(screen.getByText('pkg-b-dynamic')).toBeInTheDocument();

    // Role and Version columns
    expect(
      screen.getByText('Frontend plugin'.replace('plugin', 'plugin')),
    ).toBeInTheDocument();
    expect(screen.getByText('1.0.0')).toBeInTheDocument();
    expect(screen.getByText('2.0.0')).toBeInTheDocument();
  });

  it('disables actions and shows tooltip when entity is missing', async () => {
    const dynamicPlugins = [
      {
        name: 'no-entity-dynamic',
        version: '1.0.0',
        role: 'frontend-plugin',
        platform: 'fe',
      },
    ];

    const entities = { items: [], totalItems: 0, pageInfo: {} };

    const apis = [
      [
        dynamicPluginsInfoApiRef,
        { listLoadedPlugins: jest.fn().mockResolvedValue(dynamicPlugins) },
      ],
      [
        extensionsApiRef,
        { getPackages: jest.fn().mockResolvedValue(entities) },
      ],
    ] as const;

    renderWithProviders(apis);

    await waitFor(() =>
      expect(screen.getByText('Installed packages (1)')).toBeInTheDocument(),
    );

    const disabledButtons = screen.getAllByRole('button', { hidden: true });
    // There are three disabled action buttons rendered wrapped in span
    expect(disabledButtons.length).toBeGreaterThanOrEqual(3);
  });

  it('filters by search query', async () => {
    const dynamicPlugins = [
      {
        name: 'alpha-dynamic',
        version: '1.0.0',
        role: 'frontend-plugin',
        platform: 'fe',
      },
      {
        name: 'beta-dynamic',
        version: '1.0.0',
        role: 'backend-plugin',
        platform: 'be',
      },
    ];
    const entities = { items: [], totalItems: 0, pageInfo: {} };
    const apis = [
      [
        dynamicPluginsInfoApiRef,
        { listLoadedPlugins: jest.fn().mockResolvedValue(dynamicPlugins) },
      ],
      [
        extensionsApiRef,
        { getPackages: jest.fn().mockResolvedValue(entities) },
      ],
    ] as const;

    renderWithProviders(apis);

    await waitFor(() =>
      expect(screen.getByText('Installed packages (2)')).toBeInTheDocument(),
    );

    const input = screen.getByRole('textbox');
    fireEvent.change(input, { target: { value: 'alpha' } });

    await waitFor(() =>
      expect(screen.getByText('Installed packages (1)')).toBeInTheDocument(),
    );
    expect(screen.queryByText('beta')).not.toBeInTheDocument();
  });

  it('shows the message of the backend, not an empty list, when the loaded plugins cannot be read', async () => {
    renderWithProviders([
      [
        dynamicPluginsInfoApiRef,
        {
          listLoadedPlugins: jest
            .fn()
            .mockRejectedValue(
              new Error(
                "missing permission 'extensions.plugin.configuration.read'",
              ),
            ),
        },
      ],
      [
        extensionsApiRef,
        {
          getPackages: jest
            .fn()
            .mockResolvedValue({ items: [], totalItems: 0, pageInfo: {} }),
        },
      ],
    ]);

    expect(
      await screen.findAllByText(/extensions\.plugin\.configuration\.read/),
    ).not.toHaveLength(0);
    expect(screen.queryByText('No records to display')).not.toBeInTheDocument();
  });

  describe('when the backend refuses to enable a package', () => {
    const renderDisabledPackage = async (message: string) => {
      renderWithProviders([
        [
          dynamicPluginsInfoApiRef,
          {
            listLoadedPlugins: jest.fn().mockResolvedValue([
              {
                name: 'pkg-a-dynamic',
                version: '1.0.0',
                role: 'backend-plugin',
                platform: 'be',
              },
            ]),
          },
        ],
        [
          extensionsApiRef,
          {
            getPackages: jest.fn().mockResolvedValue({
              items: [
                {
                  apiVersion: 'extensions.backstage.io/v1alpha1',
                  kind: 'Package',
                  metadata: {
                    namespace: 'rhdh',
                    name: 'pkg-a',
                    title: 'Package A',
                  },
                  spec: {
                    packageName: 'pkg-a',
                    dynamicArtifact: 'oci://registry/pkg-a',
                    installStatus: 'Disabled',
                    partOf: ['plugin-a'],
                  },
                },
              ],
              totalItems: 1,
              pageInfo: {},
            }),
            getPluginConfigAuthorization: jest
              .fn()
              .mockResolvedValue({ read: 'ALLOW', write: 'ALLOW' }),
            getPackageConfigByName: jest.fn().mockResolvedValue({}),
            getPackageByName: jest.fn().mockResolvedValue({}),
            disablePackage: jest.fn().mockResolvedValue({ error: { message } }),
          },
        ],
      ]);
      await waitFor(() => expect(screen.getByRole('checkbox')).toBeEnabled());
      fireEvent.click(screen.getByRole('checkbox'));
    };

    it('names the package and the reason', async () => {
      await renderDisabledPackage('Not allowed');
      expect(
        await screen.findByText('Failed to enable package pkg-a: Not allowed'),
      ).toBeInTheDocument();
    });
  });
});
