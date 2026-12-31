import { createTranslationMessages } from '@backstage/core-plugin-api/alpha';
import { pendingChangesTranslationRef } from './ref';

export default createTranslationMessages({
  ref: pendingChangesTranslationRef,
  full: true,
  messages: {
    summary_one:
      '{{count}} ausstehende Änderung wird nach dem Neustart wirksam',
    summary_other:
      '{{count}} ausstehende Änderungen werden nach dem Neustart wirksam',
    pendingInstall: 'Installation ausstehend',
    pendingRemoval: 'Entfernung ausstehend',
    goToMarketplace: 'Zum Marketplace',
  },
});
