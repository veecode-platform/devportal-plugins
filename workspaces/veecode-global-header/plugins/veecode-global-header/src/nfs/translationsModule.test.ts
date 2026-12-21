import root from './index';
import translationsModule from './translationsModule';

// O carregador dinâmico do portal só lê o default export de cada módulo exposto, e a entrada de traduções do app só
// aceita tradução de um módulo do plugin `app`: o default de "./translations" tem de ser esse módulo.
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
