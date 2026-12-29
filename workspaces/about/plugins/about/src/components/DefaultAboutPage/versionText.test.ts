import { versionOrNotReported } from './versionText';

describe('versionOrNotReported', () => {
  it.each([undefined, '', 'N/A'])(
    'says that the version is not reported when it is %p',
    version => {
      expect(versionOrNotReported(version)).toBe(
        'Not reported by this installation',
      );
    },
  );

  it.each(['4.0.0', '4.0.0-rc.6'])(
    'shows the installed version %s',
    version => {
      expect(versionOrNotReported(version)).toBe(version);
    },
  );
});
