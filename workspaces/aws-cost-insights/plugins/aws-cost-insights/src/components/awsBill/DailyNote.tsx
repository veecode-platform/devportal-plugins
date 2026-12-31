import { FC } from 'react';
import Typography from '@material-ui/core/Typography';
import { useTranslationRef } from '@backstage/core-plugin-api/alpha';
import { costInsightsTranslationRef } from '../../translations';
import { BillDay } from '../../api/CostPerAppClient';
import { formatUsd } from '../costShared';
import { TAX_SERVICE, averageDay, dailyCosts, isToday } from './billModel';

/** The average of the whole days, and what the chart or the average leaves out. */
export const DailyNote: FC<{ days: ReadonlyArray<BillDay>; today: Date }> = ({
  days,
  today,
}) => {
  const { t } = useTranslationRef(costInsightsTranslationRef);
  const locale = t('costShared.locale');
  const average = averageDay(dailyCosts(days), today);
  const taxes = days.reduce(
    (sum, day) => sum + (day.services[TAX_SERVICE] ?? 0),
    0,
  );
  const sentences = [
    average !== null &&
      t('adminCost.daily.average' as any, {
        amount: formatUsd(average, locale),
      }),
    days.some(({ date }) => isToday(date, today)) && t('adminCost.daily.today'),
    taxes > 0 &&
      t('adminCost.daily.taxes' as any, { amount: formatUsd(taxes, locale) }),
  ].filter(Boolean);
  if (sentences.length === 0) return null;
  return (
    <Typography variant="body2" color="textSecondary" style={{ marginTop: 8 }}>
      {sentences.join(' ')}
    </Typography>
  );
};
