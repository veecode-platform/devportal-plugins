import { createTranslationMessages } from '@backstage/core-plugin-api/alpha';
import { pendingChangesTranslationRef } from './ref';

export default createTranslationMessages({
  ref: pendingChangesTranslationRef,
  full: true,
  messages: {
    summary_one: '{{count}} cambio pendiente se aplicará tras el reinicio',
    summary_other: '{{count}} cambios pendientes se aplicarán tras el reinicio',
    pendingInstall: 'Instalación pendiente',
    pendingRemoval: 'Eliminación pendiente',
    goToMarketplace: 'Ir a Marketplace',
  },
});
