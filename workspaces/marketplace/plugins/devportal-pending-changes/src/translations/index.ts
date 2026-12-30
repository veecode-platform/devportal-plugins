import { createTranslationResource } from '@backstage/core-plugin-api/alpha';
import { pendingChangesTranslationRef } from './ref';

export const pendingChangesTranslations = createTranslationResource({
  ref: pendingChangesTranslationRef,
  translations: {
    de: () => import('./de'),
    es: () => import('./es'),
    fr: () => import('./fr'),
    it: () => import('./it'),
    ja: () => import('./ja'),
    pt: () => import('./pt'),
  },
});

export { pendingChangesTranslationRef };
