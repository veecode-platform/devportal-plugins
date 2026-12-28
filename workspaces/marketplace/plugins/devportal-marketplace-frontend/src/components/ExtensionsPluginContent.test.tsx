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

import type { ReactNode } from 'react';
import { BrowserRouter } from 'react-router-dom';

import { mockApis, MockErrorApi, TestApiProvider } from '@backstage/test-utils';

import { fireEvent, render, waitFor } from '@testing-library/react';
import { ExtensionsPluginContent } from './ExtensionsPluginContent';
import { extensionsApiRef } from '../api';
import { usePluginConfigurationPermissions } from '../hooks/usePluginConfigurationPermissions';
import { usePlugin } from '../hooks/usePlugin';
import { usePluginPackages } from '../hooks/usePluginPackages';
import { ExtensionsPluginInstallStatus } from '@red-hat-developer-hub/backstage-plugin-extensions-common';
import { errorApiRef } from '@backstage/core-plugin-api';
import { translationApiRef } from '@backstage/core-plugin-api/alpha';
import { QueryClientProvider } from '@tanstack/react-query';
import { queryClient } from '../queryclient';

jest.mock('@backstage/core-plugin-api', () => {
  const actual = jest.requireActual('@backstage/core-plugin-api');
  return {
    ...actual,
    attachComponentData: jest.fn(),
    useRouteRef: jest.fn().mockImplementation(() => () => '/mock-plugin-route'),
    useRouteRefParams: jest
      .fn()
      .mockReturnValue({ namespace: 'default', name: 'test' }),
  };
});

jest.mock('../hooks/usePluginConfigurationPermissions', () => ({
  usePluginConfigurationPermissions: jest.fn(),
}));

jest.mock('../hooks/usePlugin', () => ({
  usePlugin: jest.fn(),
}));

jest.mock('../hooks/usePluginPackages', () => ({
  usePluginPackages: jest.fn(),
}));

const usePluginMock = usePlugin as jest.Mock;
const usePluginPackagesMock = usePluginPackages as jest.Mock;
const usePluginConfigurationPermissionsMock =
  usePluginConfigurationPermissions as jest.Mock;

queryClient.setDefaultOptions({
  queries: { retry: false },
});

beforeEach(() => {
  usePluginConfigurationPermissionsMock.mockReturnValue({
    data: {
      write: 'ALLOW',
      read: 'ALLOW',
    },
    isLoading: false,
    error: null,
    refetch: jest.fn(),
  });
  jest.clearAllMocks();
});

const mockExtensionsApi = {
  getPluginPackages: jest.fn(),
  disablePlugin: jest.fn(),
};

afterEach(() => {
  jest.clearAllMocks();
});

const renderWithProviders = (ui: ReactNode) =>
  render(
    <TestApiProvider
      apis={[
        [extensionsApiRef, mockExtensionsApi],
        [errorApiRef, new MockErrorApi()],
        [translationApiRef, mockApis.translation()],
      ]}
    >
      <BrowserRouter>
        <QueryClientProvider client={queryClient}>{ui}</QueryClientProvider>
      </BrowserRouter>
    </TestApiProvider>,
  );

describe('ExtensionsPluginContent', () => {
  const packages = [
    {
      metadata: {
        annotations: {},
        name: 'backstage-community-plugin-3scale-backend',
        namespace: 'extensions-plugin-demo',
        title: '@backstage-community/plugin-3scale-backend',
      },
      apiVersion: 'extensions.backstage.io/v1alpha1',
      kind: 'Package',
      spec: {
        packageName: '@backstage-community/plugin-3scale-backend',
        dynamicArtifact:
          './dynamic-plugins/dist/backstage-community-plugin-3scale-backend-dynamic',
        partOf: ['backstage-community-plugin-3scale-backend'],
      },
    },
  ];

  const plugin = {
    metadata: {
      annotations: {},
      namespace: 'extensions-plugin-demo',
      name: '3scale',
      title: 'APIs with 3scale',
      description: 'Synchronize 3scale content into the Backstage catalog.',
    },
    apiVersion: 'extensions.backstage.io/v1alpha1',
    kind: 'Plugin',
    spec: {
      packages: ['backstage-community-plugin-3scale-backend'],
    },
  };

  usePluginPackagesMock.mockReturnValue({
    isLoading: false,
    data: packages,
  });
  usePluginMock.mockReturnValue({
    isLoading: false,
    data: plugin,
  });
  it('should have the Install button enabled', async () => {
    const { getByText } = renderWithProviders(
      <ExtensionsPluginContent plugin={plugin} />,
    );
    expect(getByText('Install')).toBeInTheDocument();
    const installButton = getByText('Install');
    expect(installButton).toBeEnabled();
  });

  it('should have the Install button disabled for read-only access', async () => {
    usePluginConfigurationPermissionsMock.mockReturnValue({
      data: {
        write: 'DENY',
        read: 'ALLOW',
      },
      isLoading: false,
      error: null,
      refetch: jest.fn(),
    });

    const { getByTestId } = renderWithProviders(
      <ExtensionsPluginContent plugin={plugin} />,
    );
    expect(getByTestId('install-disabled')).toBeDisabled();
  });

  it('should have the Install button disabled', async () => {
    usePluginConfigurationPermissionsMock.mockReturnValue({
      data: {
        write: 'DENY',
        read: 'DENY',
      },
      isLoading: false,
      error: null,
      refetch: jest.fn(),
    });

    const { getByText } = renderWithProviders(
      <ExtensionsPluginContent plugin={plugin} />,
    );
    expect(getByText('Install')).toBeInTheDocument();
    const installButton = getByText('Install');
    expect(installButton).toBeDisabled();
  });

  it('should render the Actions button', async () => {
    usePluginPackagesMock.mockReturnValue({
      isLoading: false,
      data: packages,
    });

    const installedPlugin = {
      ...plugin,
      spec: {
        ...plugin.spec,
        installStatus: ExtensionsPluginInstallStatus.Installed,
      },
    };

    const { getByText, getByTestId } = renderWithProviders(
      <ExtensionsPluginContent plugin={installedPlugin} />,
    );
    expect(getByText('Actions')).toBeInTheDocument();
    const actionsButton = getByTestId('plugin-actions');
    fireEvent.click(actionsButton);

    expect(getByTestId('actions-button')).toBeInTheDocument();
    expect(getByTestId('disable-plugin')).toBeInTheDocument();
  });

  it('should have the Install button disabled for read-only access even when the plugin is installed', async () => {
    usePluginConfigurationPermissionsMock.mockReturnValue({
      data: {
        write: 'DENY',
        read: 'ALLOW',
      },
      isLoading: false,
      error: null,
      refetch: jest.fn(),
    });
    const installedPlugin = {
      ...plugin,
      spec: {
        ...plugin.spec,
        installStatus: ExtensionsPluginInstallStatus.Installed,
      },
    };

    const { getByTestId } = renderWithProviders(
      <ExtensionsPluginContent plugin={installedPlugin} />,
    );
    expect(getByTestId('install-disabled')).toBeDisabled();
  });

  it('should have the View button when package is missing dynamicArtifact', async () => {
    const packageWithoutDynamicArtifact = {
      ...packages[0],
      spec: {
        partOf: ['backstage-community-plugin-3scale-backend'],
      },
    };

    const { getByText } = renderWithProviders(
      <ExtensionsPluginContent plugin={packageWithoutDynamicArtifact} />,
    );
    expect(getByText('View')).toBeInTheDocument();
  });

  it('should render the Actions button when packages have dynamicArtifact', async () => {
    const installedPlugin = {
      ...plugin,
      spec: {
        ...plugin.spec,
        installStatus: ExtensionsPluginInstallStatus.Installed,
      },
    };

    usePluginPackagesMock.mockReturnValue({
      isLoading: false,
      data: packages,
    });

    const { getByText, getByTestId } = renderWithProviders(
      <ExtensionsPluginContent plugin={installedPlugin} />,
    );
    expect(getByText('Actions')).toBeInTheDocument();
    const actionsButton = getByTestId('plugin-actions');
    fireEvent.click(actionsButton);

    expect(getByTestId('actions-button')).toBeInTheDocument();
    expect(getByTestId('disable-plugin')).toBeInTheDocument();
  });

  it('should show the installation warning when enabling is refused', async () => {
    usePluginPackagesMock.mockReturnValue({ isLoading: false, data: packages });
    mockExtensionsApi.disablePlugin.mockResolvedValue({
      error: {
        message:
          'Missing environment variables in the portal pod: GITLAB_HOST. Create them as environment variables of the portal pod.',
      },
    });
    const disabledPlugin = {
      ...plugin,
      spec: {
        ...plugin.spec,
        installStatus: ExtensionsPluginInstallStatus.Disabled,
      },
    };

    const { getByTestId, findByTestId, queryByTestId } = renderWithProviders(
      <ExtensionsPluginContent plugin={disabledPlugin} />,
    );
    fireEvent.click(getByTestId('plugin-actions'));
    fireEvent.click(getByTestId('enable-plugin'));

    const warning = await findByTestId('missing-environment-variables');
    expect(warning).toHaveTextContent('GITLAB_HOST');
    expect(mockExtensionsApi.disablePlugin).toHaveBeenCalledWith(
      'extensions-plugin-demo',
      '3scale',
      false,
    );
    // The plugin was not enabled, so the menu still offers to enable it.
    await waitFor(() => expect(queryByTestId('enable-plugin')).toBeNull());
    fireEvent.click(getByTestId('plugin-actions'));
    expect(getByTestId('enable-plugin')).toBeInTheDocument();
  });
});
