import { createTranslationRef } from '@backstage/core-plugin-api/alpha';

export const pendingChangesTranslationRef = createTranslationRef({
  id: 'plugin.pending-changes',
  messages: {
    summary_one: '{{count}} pending change will take effect after restart',
    summary_other: '{{count}} pending changes will take effect after restart',
    pendingInstall: 'Pending install',
    pendingRemoval: 'Pending removal',
    goToMarketplace: 'Go to Marketplace',
  },
});
