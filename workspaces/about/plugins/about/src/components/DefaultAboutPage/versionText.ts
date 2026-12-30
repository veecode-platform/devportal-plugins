import gt from 'semver/functions/gt';
import valid from 'semver/functions/valid';

const NOT_REPORTED = 'Not reported by this installation';

/** The backend answers `N/A` when the image does not carry the version. */
export const isKnown = (version?: string): version is string =>
  Boolean(version) && version !== 'N/A';

export const versionOrNotReported = (version?: string): string =>
  isKnown(version) ? version : NOT_REPORTED;

/** True only when both are semantic versions and the latest is newer: any other pair says nothing about an update. */
export const hasUpdate = (current?: string, latest?: string): boolean => {
  const installed = valid(current);
  const published = valid(latest);
  return Boolean(installed && published && gt(published, installed));
};

export const devportalVersionText = (
  current?: string,
  latest?: string,
): string => {
  if (!isKnown(current)) return NOT_REPORTED;
  if (hasUpdate(current, latest)) {
    return `Its current version is ${current}. Update to version ${latest}`;
  }
  return current === latest
    ? `You are using the latest available version: ${current}`
    : current;
};
