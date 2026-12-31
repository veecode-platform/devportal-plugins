import plugin from './index';
import translationsModule from './translationsModule';

// The dynamic loader of the portal reads only the default export of each exposed module, and the translations input of the app
// accepts only a module of the `app` plugin: the second module (./translations) has to be that module, as its default.
describe('veecode-homepage (NFS)', () => {
  it('expõe o plugin como default de "."', () => {
    expect((plugin as unknown as { $$type: string }).$$type).toBe(
      '@backstage/FrontendPlugin',
    );
  });

  it('expõe o módulo de traduções do app como default de "./translations"', () => {
    const mod = translationsModule as unknown as {
      $$type: string;
      pluginId: string;
    };
    expect(mod.$$type).toBe('@backstage/FrontendModule');
    expect(mod.pluginId).toBe('app');
  });

  it('tem as mensagens em português com a chave pt', async () => {
    const pt = await import('./translations/pt');
    expect(pt.default).toBeDefined();
  });
});
