import { createTranslationMessages } from '@backstage/core-plugin-api/alpha';
import { pendingChangesTranslationRef } from './ref';

export default createTranslationMessages({
  ref: pendingChangesTranslationRef,
  full: true,
  messages: {
    summary_one: '保留中の変更 {{count}} 件は再起動後に有効になります',
    summary_other: '保留中の変更 {{count}} 件は再起動後に有効になります',
    pendingInstall: 'インストール保留中',
    pendingRemoval: '削除保留中',
    goToMarketplace: 'Marketplace に移動',
  },
});
