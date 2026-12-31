// Second module of the package (`./translations` in package.json). The dynamic loader of the portal
// (@backstage/frontend-dynamic-feature-loader) reads only the default export of each exposed module: the one of "." is the plugin,
// and the one here is the translations module of the app. Without it, the Portuguese texts never reached the portal.
export { veecodeHomepageTranslationsModule as default } from './nfs';
