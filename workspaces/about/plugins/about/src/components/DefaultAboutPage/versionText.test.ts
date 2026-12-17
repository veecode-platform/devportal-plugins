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

  it('offers the update only when both versions are known and differ', () => {
    expect(devportalVersionText('4.0.0', '4.1.0')).toBe(
      'Its current version is 4.0.0. Update to version 4.1.0',
    );
    expect(hasUpdate('4.0.0', '4.1.0')).toBe(true);
    expect(devportalVersionText('4.1.0', '4.1.0')).toBe(
      'You are using the latest available version: 4.1.0',
    );
    expect(hasUpdate('4.1.0', '4.1.0')).toBe(false);
  });
});
