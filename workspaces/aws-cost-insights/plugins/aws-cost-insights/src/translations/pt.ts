import { createTranslationMessages } from '@backstage/core-plugin-api/alpha';
import { adminPtMessages } from './messages/admin.pt';
import { databasePtMessages } from './messages/database.pt';
import { ownerPtMessages } from './messages/owner.pt';
import { sharedPtMessages } from './messages/shared.pt';
import { costInsightsTranslationRef } from './ref';

const costInsightsPtMessages = createTranslationMessages({
  ref: costInsightsTranslationRef,
  full: true,
  messages: {
    ...adminPtMessages,
    ...ownerPtMessages,
    ...sharedPtMessages,
    ...databasePtMessages,
    'periodSelect.past30Days': 'Últimos 30 dias',
    'periodSelect.past60Days': 'Últimos 60 dias',
    'periodSelect.past90Days': 'Últimos 90 dias',
    'periodSelect.past180Days': 'Últimos 6 meses (180 dias)',
    'periodSelect.customRange': 'Personalizado...',
    'periodSelect.customTitle': 'Selecionar Intervalo de Datas',
    'periodSelect.startDate': 'Data Inicial',
    'periodSelect.endDate': 'Data Final',
    'periodSelect.apply': 'Aplicar',
    'periodSelect.cancel': 'Cancelar',
    'periodSelect.presetLabel': 'Pré-definidos',
    'periodSelect.daysSuffix': 'd',
    'periodSelect.invalidRangeAlert':
      'A data final deve ser maior ou igual à data inicial.',
  },
});

export default costInsightsPtMessages;
