import plugin from './index';
import translationsModule from './translationsModule';

// O carregador dinâmico do portal só lê o default export de cada módulo exposto, e a entrada de traduções do app só
// aceita tradução de um módulo do plugin `app`: o segundo módulo (./translations) tem de ser esse módulo, como default.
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
