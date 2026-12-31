import { createTranslationMessages } from '@backstage/core-plugin-api/alpha';
import { pendingChangesTranslationRef } from './ref';

export default createTranslationMessages({
  ref: pendingChangesTranslationRef,
  full: true,
  messages: {
    summary_one:
      '{{count}} modification en attente prendra effet après le redémarrage',
    summary_other:
      '{{count}} modifications en attente prendront effet après le redémarrage',
    pendingInstall: 'Installation en attente',
    pendingRemoval: 'Suppression en attente',
    goToMarketplace: 'Accéder à Marketplace',
  },
});
