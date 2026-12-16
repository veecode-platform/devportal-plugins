import { createTranslationResource } from '@backstage/core-plugin-api/alpha';
import { platformValueTranslationRef } from './ref';

export const platformValueTranslations = createTranslationResource({
  ref: platformValueTranslationRef,
  translations: {
    pt: () => import('./pt'),
  },
});

export { platformValueTranslationRef } from './ref';
export type { ValueTranslate } from './ref';
export { useValueTranslation } from './useValueTranslation';
