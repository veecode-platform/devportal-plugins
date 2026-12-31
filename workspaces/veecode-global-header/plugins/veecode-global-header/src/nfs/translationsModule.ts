// Second module of the package (`./translations` in package.json). The dynamic loader of the portal
// (@backstage/frontend-dynamic-feature-loader) reads only the default export of each exposed module, and the translations input
// of the app accepts only a module of the `app` plugin: that module is the default here. Without it, Portuguese never reached the portal.
export { veecodeGlobalHeaderTranslationsModule as default } from './index';
