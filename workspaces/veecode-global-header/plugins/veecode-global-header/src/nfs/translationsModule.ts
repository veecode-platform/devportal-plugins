// Segundo módulo do pacote (`./translations` no package.json). O carregador dinâmico do portal
// (@backstage/frontend-dynamic-feature-loader) lê só o default export de cada módulo exposto, e a entrada de traduções do app
// só aceita tradução de um módulo do plugin `app`: este módulo é o default daqui. Sem ele, o português nunca chegava ao portal.
export { veecodeGlobalHeaderTranslationsModule as default } from './index';
