import { createTranslationMessages } from '@backstage/core-plugin-api/alpha';
import { pendingChangesTranslationRef } from './ref';

export default createTranslationMessages({
  ref: pendingChangesTranslationRef,
  full: true,
  messages: {
    summary_one: '{{count}} modifica in sospeso avrà effetto dopo il riavvio',
    summary_other:
      '{{count}} modifiche in sospeso avranno effetto dopo il riavvio',
    pendingInstall: 'Installazione in sospeso',
    pendingRemoval: 'Rimozione in sospeso',
    goToMarketplace: 'Vai a Marketplace',
  },
});
