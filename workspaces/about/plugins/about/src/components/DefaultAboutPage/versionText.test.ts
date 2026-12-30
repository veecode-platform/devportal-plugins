import {
  devportalVersionText,
  hasUpdate,
  versionOrNotReported,
} from './versionText';

describe('versionText', () => {
  it.each([undefined, '', 'N/A'])(
    'says that the version is not reported when it is %p',
    version => {
      expect(devportalVersionText(version, undefined)).toBe(
        'Not reported by this installation',
      );
      expect(versionOrNotReported(version)).toBe(
        'Not reported by this installation',
      );
      expect(hasUpdate(version, '4.1.0')).toBe(false);
    },
  );

  it('shows only the current version when the latest is unknown', () => {
    expect(devportalVersionText('4.0.0', undefined)).toBe('4.0.0');
    expect(hasUpdate('4.0.0', undefined)).toBe(false);
  });

  it.each([
    ['4.0.0', '4.1.0'],
    ['4.9.0', '4.10.0'],
    ['4.1.0-rc.1', '4.1.0'],
  ])('offers the update from %s to %s', (current, latest) => {
    expect(devportalVersionText(current, latest)).toBe(
      `Its current version is ${current}. Update to version ${latest}`,
    );
    expect(hasUpdate(current, latest)).toBe(true);
  });

  it('says that the version is the latest when both are equal', () => {
    expect(devportalVersionText('4.1.0', '4.1.0')).toBe(
      'You are using the latest available version: 4.1.0',
    );
    expect(hasUpdate('4.1.0', '4.1.0')).toBe(false);
  });

  it.each([
    ['is older', '4.1.0', '4.0.0'],
    ['is not a semantic version', '4.1.0', '2026.12'],
    ['cannot be compared with the installed one', 'dev', '4.1.0'],
  ])(
    'shows only the current version when the published one %s',
    (_, current, latest) => {
      expect(devportalVersionText(current, latest)).toBe(current);
      expect(hasUpdate(current, latest)).toBe(false);
    },
  );
});
