// Formato raiz: o plugin do front-end novo é o default export de "."; o antigo segue com os mesmos nomes.
export { default, kongServiceManagerTranslationsModule } from './nfs';
export {
  kongServiceManagerPlugin,
  KongServiceManagerContent,
  kongServiceManagerTranslationRef,
  kongServiceManagerTranslations,
} from './plugin';
export { kongServiceManagerApiRef, KongServiceManagerClient } from './api';
export { useEntityAnnotations } from './hooks';
