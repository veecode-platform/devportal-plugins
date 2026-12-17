const NOT_REPORTED = 'Not reported by this installation';

/** The backend answers `N/A` when the image does not carry the version. */
export const isKnown = (version?: string): version is string =>
  Boolean(version) && version !== 'N/A';

export const versionOrNotReported = (version?: string): string =>
  isKnown(version) ? version : NOT_REPORTED;

/** True only when both versions are known: an unknown one says nothing about an update. */
export const hasUpdate = (current?: string, latest?: string): boolean =>
  isKnown(current) && isKnown(latest) && current !== latest;

export const devportalVersionText = (
  current?: string,
  latest?: string,
): string => {
  if (!isKnown(current)) return NOT_REPORTED;
  if (!isKnown(latest)) return current;
  return hasUpdate(current, latest)
    ? `Its current version is ${current}. Update to version ${latest}`
    : `You are using the latest available version: ${current}`;
};
