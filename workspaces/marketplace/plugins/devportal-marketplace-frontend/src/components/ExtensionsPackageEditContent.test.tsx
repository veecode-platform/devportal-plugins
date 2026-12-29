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

import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { parse } from 'yaml';

import { useInstallPackage } from '../hooks/useInstallPackage';
import { usePackageConfig } from '../hooks/usePackageConfig';
import { ExtensionsPackageEditContent } from './ExtensionsPackageEditContent';

jest.mock('../hooks/useInstallPackage', () => ({
  useInstallPackage: jest.fn(),
}));

jest.mock('../hooks/usePackageConfig', () => ({
  usePackageConfig: jest.fn(),
}));

jest.mock('@backstage/core-plugin-api', () => ({
  ...jest.requireActual('@backstage/core-plugin-api'),
  useRouteRefParams: () => ({ namespace: 'rhdh', name: 'azure-devops' }),
}));

const mockEditor = { value: '' };

jest.mock('./CodeEditorContext', () => {
  const editor = {
    getValue: () => mockEditor.value,
    setValue: (value: string) => {
      mockEditor.value = value;
    },
  };
  return { useCodeEditor: () => editor };
});

jest.mock('./CodeEditorCard', () => ({ CodeEditorCard: () => null }));

describe('ExtensionsPackageEditContent', () => {
  it('saves a stored configuration with lists as it is in the editor', async () => {
    const install = jest.fn().mockResolvedValue({ status: 'OK' });
    (useInstallPackage as jest.Mock).mockReturnValue({ mutateAsync: install });
    const configYaml = `- package: oci://example/azure-devops
  disabled: false
  pluginConfig:
    azureDevOps:
      organizations:
        - organization: one
          host: dev.azure.com
        - organization: two
`;
    (usePackageConfig as jest.Mock).mockReturnValue({
      isSuccess: true,
      data: { configYaml },
    });

    render(
      <QueryClientProvider client={new QueryClient()}>
        <MemoryRouter>
          <ExtensionsPackageEditContent
            pkg={
              {
                metadata: { namespace: 'rhdh', name: 'azure-devops' },
                spec: { dynamicArtifact: 'oci://example/azure-devops' },
              } as any
            }
          />
        </MemoryRouter>
      </QueryClientProvider>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));

    await waitFor(() => expect(install).toHaveBeenCalled());
    expect(parse(install.mock.calls[0][0].configYaml)).toEqual(
      parse(configYaml)[0],
    );
  });
});
