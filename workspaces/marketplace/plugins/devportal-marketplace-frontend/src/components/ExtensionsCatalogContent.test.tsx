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
import { configApiRef } from '@backstage/core-plugin-api';
import {
  mockApis,
  renderInTestApp,
  TestApiProvider,
} from '@backstage/test-utils';
import { screen } from '@testing-library/react';
import { ExtensionsCatalogContent } from './ExtensionsCatalogContent';
import { useFilteredPlugins } from '../hooks/useFilteredPlugins';
import { useCollections } from '../hooks/useCollections';
import { mockPlugins } from '../__fixtures__/mockPlugins';

const useFilteredPluginsMock = useFilteredPlugins as jest.Mock;
const useCollectionsMock = useCollections as jest.Mock;

jest.mock('../hooks/useCollections', () => ({
  useCollections: jest.fn(),
}));

jest.mock('../hooks/useFilteredPlugins', () => ({
  useFilteredPlugins: jest.fn(),
}));

jest.mock('../hooks/usePluginFacet', () => ({
  usePluginFacet: jest.fn().mockReturnValue({
    data: [],
  }),
}));

jest.mock('../hooks/usePluginFacets', () => ({
  usePluginFacets: jest.fn().mockReturnValue({
    data: [],
  }),
}));

jest.mock('../hooks/useFilteredPluginFacet', () => ({
  useFilteredPluginFacet: jest.fn().mockReturnValue({
    data: [],
  }),
}));

jest.mock('../hooks/useFilteredSupportTypes', () => ({
  useFilteredSupportTypes: jest.fn().mockReturnValue({
    data: [],
  }),
}));

afterAll(() => {
  jest.clearAllMocks();
});

describe('ExtensionsCatalogContent', () => {
  it('should show empty state with no plugins', async () => {
    useFilteredPluginsMock.mockReturnValue({
      data: {
        totalItems: 0,
      },
    });

    const { container, getByText } = await renderInTestApp(
      <ExtensionsCatalogContent />,
    );
    expect(getByText('No plugins found')).toBeInTheDocument();
    const hrefs = Array.from(container.querySelectorAll('a[href^="http"]'));
    expect(hrefs.map(a => a.getAttribute('href'))).toEqual([
      'https://docs.platform.vee.codes/devportal/plugins/ecosystem/',
      'https://docs.platform.vee.codes/devportal/plugins/',
    ]);
  });

  it('should show empty state when filters return no results', async () => {
    useCollectionsMock.mockReturnValue({
      data: {
        featuredCollections: [],
      },
    });
    useFilteredPluginsMock.mockReturnValue({
      data: {
        totalItems: 10,
        items: mockPlugins,
        filteredItems: 0,
      },
    });

    const { getByText } = await renderInTestApp(<ExtensionsCatalogContent />);
    expect(
      getByText('No results found. Adjust your filters and try again.'),
    ).toBeInTheDocument();
  });

  it('should show empty state with no extensions backend found', async () => {
    useFilteredPluginsMock.mockReturnValue({
      error: {
        message: '404',
      },
    });

    const { getByText } = await renderInTestApp(<ExtensionsCatalogContent />);
    expect(
      getByText('Must enable the Extensions backend plugin'),
    ).toBeInTheDocument();
  });

  describe('links of the empty state', () => {
    const renderEmptyState = (config: { extensions?: object } = {}) => {
      useFilteredPluginsMock.mockReturnValue({ data: { totalItems: 0 } });
      return renderInTestApp(
        <TestApiProvider
          apis={[[configApiRef, mockApis.config({ data: config as {} })]]}
        >
          <ExtensionsCatalogContent />
        </TestApiProvider>,
      );
    };
    const target = (name: RegExp) =>
      screen.getByRole('button', { name }).getAttribute('href');

    it('go to the VeeCode documentation by default', async () => {
      await renderEmptyState();

      expect(target(/View all plugins/)).toBe(
        'https://docs.platform.vee.codes/devportal/plugins/ecosystem/',
      );
      expect(target(/View documentation/)).toBe(
        'https://docs.platform.vee.codes/devportal/plugins/',
      );
    });

    it('go to extensions.documentationUrl when it is set', async () => {
      await renderEmptyState({
        extensions: { documentationUrl: 'https://docs.example.com/portal' },
      });

      expect(target(/View all plugins/)).toBe(
        'https://docs.example.com/portal',
      );
      expect(target(/View documentation/)).toBe(
        'https://docs.example.com/portal',
      );
    });
  });
});
