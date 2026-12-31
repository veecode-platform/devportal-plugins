// Formato raiz: o plugin do front-end novo é o default export de "."; o antigo segue com os mesmos nomes.
export { default, pendingChangesTranslationsModule } from './nfs';
export { pendingChangesPlugin, PendingChangesButton } from './plugin';
export { pendingChangesApiRef } from './api';
export type { PendingChangesApi, PendingChangesResponse } from './api';
export type { PendingChangesButtonProps } from './components/PendingChangesButton/PendingChangesButton';
export {
  pendingChangesTranslationRef,
  pendingChangesTranslations,
} from './translations';
