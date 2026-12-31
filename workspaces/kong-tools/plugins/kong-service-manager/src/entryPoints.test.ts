import * as root from './index';

const rootNames = [
  'KongServiceManagerClient',
  'default',
  'kongServiceManagerApiRef',
  'kongServiceManagerTranslationRef',
  'kongServiceManagerTranslations',
  'kongServiceManagerTranslationsModule',
  'useEntityAnnotations',
];
const legacyNames = ['KongServiceManagerContent', 'kongServiceManagerPlugin'];

describe('package entry points', () => {
  it('has the new frontend system as the default export of the root', () => {
    expect(root.default).toMatchObject({ $$type: '@backstage/FrontendPlugin' });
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
