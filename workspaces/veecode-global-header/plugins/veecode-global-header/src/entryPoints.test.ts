import * as root from './index';

const rootNames = [
  'default',
  'globalHeaderTranslationRef',
  'globalHeaderTranslations',
  'veecodeGlobalHeaderTranslationsModule',
];
const legacyNames = [
  'ApplicationLauncherDropdown',
  'CompanyLogo',
  'CreateDropdown',
  'Divider',
  'GlobalHeader',
  'GlobalHeaderComponent',
  'HeaderButton',
  'HeaderIcon',
  'HeaderIconButton',
  'HelpDropdown',
  'LogoutButton',
  'MenuItemLink',
  'NotificationBanner',
  'NotificationButton',
  'ProfileDropdown',
  'RegisterAComponentSection',
  'SearchComponent',
  'SoftwareTemplatesSection',
  'Spacer',
  'StarredDropdown',
  'SupportButton',
  'ToggleThemeButton',
  'defaultGlobalHeaderComponentsMountPoints',
  'globalHeaderPlugin',
  'globalHeaderTranslations',
];

describe('package entry points', () => {
  it('has the new frontend system as the default export of the root', () => {
    expect(root.default).toMatchObject({ $$type: '@backstage/FrontendModule' });
  });

  it('keeps the old frontend system out of the root', () => {
    expect(Object.keys(root).sort()).toEqual(rootNames);
  });

  it('exports the old frontend system from ./legacy, without a default', async () => {
    const legacy = await import('./legacy');
    expect(Object.keys(legacy).sort()).toEqual(legacyNames);
  });

  it.each(['./index', './legacy'])(
    '%s alone prefixes the MUI class names',
    entry => {
      jest.isolateModules(() => {
        require(entry);
        const {
          unstable_ClassNameGenerator: generator,
        } = require('@mui/material/className');
        expect(generator.generate('MuiButton')).toBe('v5-MuiButton');
      });
    },
  );
});
