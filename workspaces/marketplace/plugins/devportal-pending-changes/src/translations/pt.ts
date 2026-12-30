import { createTranslationMessages } from '@backstage/core-plugin-api/alpha';
import { pendingChangesTranslationRef } from './ref';

export default createTranslationMessages({
  ref: pendingChangesTranslationRef,
  full: true,
  messages: {
    summary_one: '{{count}} mudança pendente terá efeito após o reinício',
    summary_other: '{{count}} mudanças pendentes terão efeito após o reinício',
    pendingInstall: 'Instalação pendente',
    pendingRemoval: 'Remoção pendente',
    goToMarketplace: 'Ir para o Marketplace',
  },
});
