import { createTranslationRef } from '@backstage/core-plugin-api/alpha';
import { adminMessages } from './messages/admin';
import { databaseMessages } from './messages/database';
import { ownerMessages } from './messages/owner';
import { sharedMessages } from './messages/shared';

export const costInsightsMessages = {
  ...adminMessages,
  ...ownerMessages,
  ...sharedMessages,
  ...databaseMessages,
  periodSelect: {
    label: 'Period',
    otherPeriods: 'Other periods',
    invalidRange: 'The end must not be before the start.',
    tooLong: 'Choose {{days}} days at most.',
    past30Days: 'Past 30 Days',
    past60Days: 'Past 60 Days',
    past90Days: 'Past 90 Days',
    past180Days: 'Past 6 Months (180 Days)',
    customRange: 'Custom Range...',
    customTitle: 'Select Custom Date Range',
    startDate: 'Start Date',
    endDate: 'End Date',
    apply: 'Apply',
    cancel: 'Cancel',
  },
};

export const costInsightsTranslationRef = createTranslationRef({
  id: 'plugin.aws-cost-insights',
  messages: costInsightsMessages,
});
