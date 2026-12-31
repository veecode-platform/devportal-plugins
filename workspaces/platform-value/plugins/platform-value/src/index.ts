// The plugin of the new frontend system is the default export. The old one is in ./legacy.
export { default, platformValueTranslationsModule } from './nfs';
export { platformValueApiRef } from './api';
export type { PlatformValueApi } from './api';
export {
  platformValueTranslationRef,
  platformValueTranslations,
} from './translations';
export type {
  CollectionReport,
  ValueOverview,
} from '@veecode-platform/backstage-plugin-platform-value-common';
