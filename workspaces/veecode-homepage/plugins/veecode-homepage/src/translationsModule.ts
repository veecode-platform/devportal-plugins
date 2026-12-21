// Segundo módulo do pacote (`./translations` no package.json). O carregador dinâmico do portal
// (@backstage/frontend-dynamic-feature-loader) lê só o default export de cada módulo exposto: o de "." é o plugin,
// e o deste é o módulo de traduções do app. Sem ele, os textos em português nunca chegavam ao portal.
export { veecodeHomepageTranslationsModule as default } from './nfs';
