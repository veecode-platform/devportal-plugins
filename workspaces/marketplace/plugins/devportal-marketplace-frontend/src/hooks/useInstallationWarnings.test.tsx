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
import { alertApiRef } from '@backstage/core-plugin-api';
import { translationApiRef } from '@backstage/core-plugin-api/alpha';
import { mockApis, TestApiProvider } from '@backstage/test-utils';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderHook } from '@testing-library/react';

import { extensionsApiRef } from '../api';
import { useEnablePlugin } from './useEnablePlugin';
import { useInstallPackage } from './useInstallPackage';
import { useInstallPlugin } from './useInstallPlugin';

const ADVICE =
  'Create them as environment variables of the portal pod before you restart the portal. Passwords, tokens and client secrets also go in pod variables, never typed in the editor: what the editor saves is stored in the database as plain text.';

const target = { namespace: 'default', name: 'example-plugin' };

// Each hook that changes an installation, called as the screens call it.
const changes: Array<[string, () => () => Promise<unknown>]> = [
  [
    'useInstallPlugin',
    () => {
      const { mutateAsync } = useInstallPlugin();
      return () => mutateAsync({ ...target, configYaml: '' });
    },
  ],
  [
    'useInstallPackage',
    () => {
      const { mutateAsync } = useInstallPackage();
      return () => mutateAsync({ ...target, configYaml: '' });
    },
  ],
  [
    'useEnablePlugin for a plugin',
    () => {
      const { mutateAsync } = useEnablePlugin(false);
      return () => mutateAsync({ ...target, disabled: false });
    },
  ],
  [
    'useEnablePlugin for a package',
    () => {
      const { mutateAsync } = useEnablePlugin(true);
      return () => mutateAsync({ ...target, disabled: false });
    },
  ],
];

const renderChange = (useChange: () => () => Promise<unknown>, answer: {}) => {
  const alertApi = { post: jest.fn(), alert$: jest.fn() };
  const respond = jest.fn().mockResolvedValue(answer);
  const wrapper = ({ children }: { children: ReactNode }) => (
    <TestApiProvider
      apis={[
        [alertApiRef, alertApi],
        [translationApiRef, mockApis.translation()],
        [
          extensionsApiRef,
          {
            installPlugin: respond,
            installPackage: respond,
            disablePlugin: respond,
            disablePackage: respond,
          },
        ],
      ]}
    >
      <QueryClientProvider client={new QueryClient()}>
        {children}
      </QueryClientProvider>
    </TestApiProvider>
  );
  const { result } = renderHook(useChange, { wrapper });
  return { alertApi, change: result.current };
};

describe('the warnings of a stored change', () => {
  it.each(changes)(
    '%s names the environment variables that the portal does not have',
    async (_name, useChange) => {
      const { alertApi, change } = renderChange(useChange, {
        status: 'OK',
        warnings: {
          missingEnvironmentVariables: ['EXAMPLE_URL', 'EXAMPLE_ID'],
        },
      });

      await change();

      expect(alertApi.post).toHaveBeenCalledTimes(1);
      expect(alertApi.post).toHaveBeenCalledWith({
        severity: 'warning',
        message: `example-plugin reads environment variables that the portal does not have: EXAMPLE_URL, EXAMPLE_ID. ${ADVICE}`,
      });
    },
  );

  it.each(changes)(
    '%s shows nothing when the answer has no warnings',
    async (_name, useChange) => {
      const { alertApi, change } = renderChange(useChange, { status: 'OK' });

      await change();

      expect(alertApi.post).not.toHaveBeenCalled();
    },
  );

  it('names the backend package that a screen needs', async () => {
    const { alertApi, change } = renderChange(changes[1][1], {
      status: 'OK',
      warnings: { missingBackendPackage: '@example/plugin-backend' },
    });

    await change();

    expect(alertApi.post).toHaveBeenCalledWith({
      severity: 'warning',
      message:
        'example-plugin needs its backend package, which is not installed: @example/plugin-backend. Install and configure it before you restart the portal.',
    });
  });

  it.each(changes)(
    '%s names the keys that another enabled package sets to another value',
    async (_name, useChange) => {
      const { alertApi, change } = renderChange(useChange, {
        status: 'OK',
        warnings: {
          conflictingConfigKeys: [
            { key: 'example.url', packageName: '@example/a' },
            { key: 'example.id', packageName: '@example/b' },
          ],
        },
      });

      await change();

      expect(alertApi.post).toHaveBeenCalledWith({
        severity: 'warning',
        message:
          'The configuration of example-plugin and of other enabled packages sets the same keys to different values: example.url (@example/a), example.id (@example/b). Use the same value in all of them before you restart the portal, or it will not start.',
      });
    },
  );

  it('names the packages of the plugin that were left out', async () => {
    const { alertApi, change } = renderChange(changes[0][1], {
      status: 'OK',
      warnings: { missingPackages: ['@example/a', '@example/b'] },
    });

    await change();

    expect(alertApi.post).toHaveBeenCalledWith({
      severity: 'warning',
      message:
        'These packages of example-plugin were left out of the installation: @example/a, @example/b.',
    });
  });

  it('names the missing setting in the same alert as the variables', async () => {
    const { alertApi, change } = renderChange(changes[0][1], {
      status: 'OK',
      warnings: {
        missingEnvironmentVariables: ['EXAMPLE_URL'],
        missingConfigurationKey:
          'extensions.installation.saveToSingleFile.file',
      },
    });

    await change();

    expect(alertApi.post).toHaveBeenCalledTimes(1);
    expect(alertApi.post).toHaveBeenCalledWith({
      severity: 'warning',
      message:
        'example-plugin reads environment variables that the portal does not have: EXAMPLE_URL. ' +
        `${ADVICE} ` +
        'extensions.installation.saveToSingleFile.file is not set. The change is stored in the database, and no installation file is written.',
    });
  });
});
