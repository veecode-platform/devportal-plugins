import plugin from './index';
import translationsModule from './translationsModule';

describe('platform-value on the new frontend system', () => {
  it('has the plugin as the default export of the package', () => {
    expect((plugin as unknown as { $$type: string }).$$type).toBe(
      '@backstage/FrontendPlugin',
    );
  });

  it('exposes the translations as a module of the app plugin', () => {
    const module = translationsModule as unknown as {
      $$type: string;
      pluginId: string;
    };
    expect(module.$$type).toBe('@backstage/FrontendModule');
    expect(module.pluginId).toBe('app');
  });
});
