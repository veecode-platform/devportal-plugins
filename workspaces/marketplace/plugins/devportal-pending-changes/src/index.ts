// The plugin of the new frontend system is the default export. The old one is in ./legacy.
export { default, pendingChangesTranslationsModule } from './nfs';
export { pendingChangesApiRef } from './api';
export type { PendingChangesApi, PendingChangesResponse } from './api';
export {
  pendingChangesTranslationRef,
  pendingChangesTranslations,
} from './translations';
