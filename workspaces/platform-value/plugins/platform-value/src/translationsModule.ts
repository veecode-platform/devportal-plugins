// The dynamic loader of the portal reads only the default export of each exposed module, and the app takes
// translations only from a module of the `app` plugin. Without this entry the page stays in English.
export { platformValueTranslationsModule as default } from './nfs';
