import { configApiRef, fetchApiRef, useApi } from '@backstage/core-plugin-api';
import useAsync from 'react-use/lib/useAsync';

const URL_KEY = 'about.latestVersionUrl';

/** Reads the latest version from the address in about.latestVersionUrl, when it is set. */
export function useSpec(): { lastVersion?: string; notice?: string } {
  const url = useApi(configApiRef).getOptionalString(URL_KEY);
  const { fetch } = useApi(fetchApiRef);

  const { value, error } = useAsync(async (): Promise<string | undefined> => {
    if (!url) {
      return undefined;
    }
    const response = await fetch(url);
    if (!response.ok) {
      throw new Error(`The request ended with status ${response.status}`);
    }
    const { version } = await response.json();
    if (typeof version !== 'string') {
      throw new Error('The answer has no version');
    }
    return version;
  }, [url, fetch]);

  if (!url) {
    return { notice: `The version check is off: ${URL_KEY} is not set.` };
  }
  return {
    lastVersion: value,
    notice: error && `No version was read from the address in ${URL_KEY}.`,
  };
}
