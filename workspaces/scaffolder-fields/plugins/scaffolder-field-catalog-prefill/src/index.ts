// The plugin of the new frontend system is the default export. The old one is in ./legacy.
export { default, catalogEntityPrefillTranslationsModule } from './nfs';
export {
  catalogEntityPrefillTranslations,
  catalogEntityPrefillTranslationRef,
} from './translations';
export type { CatalogEntityPrefillOptions } from './lib/options';
