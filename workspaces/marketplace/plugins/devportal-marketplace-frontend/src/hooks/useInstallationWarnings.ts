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

import { alertApiRef, useApi } from '@backstage/core-plugin-api';

import type { InstallationWarnings } from '../types';
import { useTranslation } from './useTranslation';

/**
 * Shows the warnings that the backend sends with a stored change. They go to
 * the alerts of the app because the install and edit pages close on success.
 */
export const useInstallationWarnings = () => {
  const alertApi = useApi(alertApiRef);
  const { t } = useTranslation();

  return (response: unknown, { name }: { name: string }) => {
    const warnings = (
      response as { warnings?: InstallationWarnings } | undefined
    )?.warnings;
    const messages: string[] = [];
    if (warnings?.missingEnvironmentVariables?.length) {
      messages.push(
        (t as any)('install.warnings.missingEnvironmentVariables', {
          name,
          names: warnings.missingEnvironmentVariables.join(', '),
        }),
        t('install.warnings.environmentVariablesAdvice'),
      );
    }
    if (warnings?.missingConfigurationKey) {
      messages.push(
        (t as any)('install.warnings.missingInstallationFile', {
          key: warnings.missingConfigurationKey,
        }),
      );
    }
    if (warnings?.missingBackendPackage) {
      messages.push(
        (t as any)('install.warnings.missingBackendPackage', {
          name,
          backend: warnings.missingBackendPackage,
        }),
      );
    }
    if (warnings?.missingPackages?.length) {
      messages.push(
        (t as any)('install.warnings.missingPackages', {
          name,
          packages: warnings.missingPackages.join(', '),
        }),
      );
    }
    if (warnings?.conflictingConfigKeys?.length) {
      messages.push(
        (t as any)('install.warnings.conflictingConfigKeys', {
          name,
          keys: warnings.conflictingConfigKeys
            .map(({ key, packageName }) => `${key} (${packageName})`)
            .join(', '),
        }),
      );
    }
    if (messages.length > 0) {
      alertApi.post({ severity: 'warning', message: messages.join(' ') });
    }
  };
};
