const NOT_REPORTED = 'Not reported by this installation';

/** The backend answers `N/A` when the image does not carry the version. */
export const versionOrNotReported = (version?: string): string =>
  version && version !== 'N/A' ? version : NOT_REPORTED;
