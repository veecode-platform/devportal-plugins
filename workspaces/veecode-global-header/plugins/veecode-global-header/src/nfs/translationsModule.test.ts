import root from './index';
import translationsModule from './translationsModule';

// The dynamic loader of the portal reads only the default export of each exposed module, and the translations input of the app
// accepts only a module of the `app` plugin: the default of "./translations" has to be that module.
describe('veecode-global-header (NFS)', () => {
  it('mantém o default de "."', () => {
    expect((root as unknown as { $$type: string }).$$type).toBe('@backstage/FrontendModule');
  });

  it('expõe o módulo de traduções do app como default de "./translations"', () => {
    const mod = translationsModule as unknown as { $$type: string; pluginId: string };
    expect(mod.$$type).toBe('@backstage/FrontendModule');
    expect(mod.pluginId).toBe('app');
  });
});
