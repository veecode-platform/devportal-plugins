// The plugin of the new frontend system is the default export. The old one is in ./legacy.
export { default, kongServiceManagerTranslationsModule } from './nfs';
export {
  kongServiceManagerTranslationRef,
  kongServiceManagerTranslations,
} from './translations';
export { kongServiceManagerApiRef, KongServiceManagerClient } from './api';
export { useEntityAnnotations } from './hooks';
