import { useTranslationRef } from '@backstage/core-plugin-api/alpha';
import { platformValueTranslationRef, type ValueTranslate } from './ref';

export function useValueTranslation(): ValueTranslate {
  return useTranslationRef(platformValueTranslationRef).t;
}
