import { extensionsTranslationsModule } from '..';
import { extensionsTranslations } from '.';
import de from './de';
import pt from './pt';

const warningKeys = (messages: object) =>
  Object.keys(messages)
    .filter(key => key.startsWith('install.errors.missingEnvironmentVariables'))
    .sort();

describe('marketplace translations', () => {
  it('are a module of the app plugin, the only one the app accepts', () => {
    expect(extensionsTranslationsModule).toMatchObject({
      $$type: '@backstage/FrontendModule',
      pluginId: 'app',
    });
  });

  it('offer Portuguese', () => {
    expect(JSON.stringify(extensionsTranslations)).toContain('"pt"');
  });

  it('have the whole missing-variable warning in Portuguese', () => {
    expect(warningKeys(pt.messages)).toHaveLength(5);
    expect(warningKeys(pt.messages)).toEqual(warningKeys(de.messages));
  });
});
