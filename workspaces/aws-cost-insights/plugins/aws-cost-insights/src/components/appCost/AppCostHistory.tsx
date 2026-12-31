import { FC } from 'react';
import Typography from '@material-ui/core/Typography';
import { useTranslationRef } from '@backstage/core-plugin-api/alpha';
import { costInsightsTranslationRef } from '../../translations';
import {
  AppCost,
  isOpenMonth,
  unmeasuredAppLines,
} from '../../api/CostPerAppClient';
import { Load, MonthBar, MonthBars, useCostColors } from '../costShared';

// The months given, oldest first. Choosing one shows it beside.
export const AppCostHistory: FC<{
  months: string[];
  costOf: (month: string) => Load<AppCost | null>;
  today: Date;
  month: string;
  onSelectMonth: (month: string) => void;
}> = ({ months, costOf, today, month, onSelectMonth }) => {
  const { t } = useTranslationRef(costInsightsTranslationRef);
  const colors = useCostColors();

  const bars = months.map((entry): MonthBar => {
    const bar = {
      month: entry,
      value: null,
      color: isOpenMonth(entry, today)
        ? colors.unassigned
        : colors.group.running,
    };
    const load = costOf(entry);
    if (load.status !== 'ok') return { ...bar, state: load.status };
    if (load.value === null) return { ...bar, state: 'none' };
    return {
      ...bar,
      state: 'ready',
      value: load.value.total,
      note:
        unmeasuredAppLines(load.value).length > 0
          ? t('appCost.historyIncomplete')
          : undefined,
    };
  });

  return (
    <>
      <MonthBars bars={bars} selected={month} onSelect={onSelectMonth} />
      <Typography
        variant="body2"
        color="textSecondary"
        style={{ marginTop: 8 }}
      >
        {bars.some(bar => bar.note)
          ? t('appCost.historyIncompleteNote')
          : t('adminCost.history.openMonth')}
      </Typography>
    </>
  );
};
