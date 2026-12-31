import { FC, ReactNode, useMemo } from 'react';
import { CompoundEntityRef } from '@backstage/catalog-model';
import Box from '@material-ui/core/Box';
import Typography from '@material-ui/core/Typography';
import Alert from '@material-ui/lab/Alert';
import { useTranslationRef } from '@backstage/core-plugin-api/alpha';
import { costInsightsTranslationRef } from '../../translations';
import { isOpenMonth, recentMonths } from '../../api/CostPerAppClient';
import {
  CardSkeleton,
  CostCard,
  CostGrid,
  CostToolbar,
  GROUP_LABEL_KEYS,
  MonthSelect,
  SectionError,
  SplitBar,
  formatMonth,
  monthPhrase,
  previousMonth,
  useCostColors,
} from '../costShared';
import { AppCostBreakdown } from './AppCostBreakdown';
import { AppCostHero, AppCostNotes } from './AppCostHero';
import { AppCostHistory } from './AppCostHistory';
import { appCostGroups } from './groups';
import { useAppCostMonths } from './useAppCostMonths';

// The entity ref reaches the backend; the app name is only shown.
export const AppCostMonth: FC<{
  entityRef: CompoundEntityRef;
  app: string;
  today: Date;
  month: string;
  notOffered: string | null;
  onMonthChange: (month: string) => void;
  /** Shown between the month and its notes, which close the page. */
  children?: ReactNode;
}> = ({
  entityRef,
  app,
  today,
  month,
  notOffered,
  onMonthChange,
  children,
}) => {
  const { t } = useTranslationRef(costInsightsTranslationRef);
  const colors = useCostColors();
  const locale = t('costShared.locale');
  const months = useMemo(() => recentMonths(today, 7), [today]);
  const isOpen = isOpenMonth(month, today);
  const history = useMemo(() => recentMonths(today, 6).reverse(), [today]);
  const { valueOf: costOf, retry } = useAppCostMonths(entityRef, [
    ...history,
    month,
    previousMonth(month),
  ]);
  const state = costOf(month);
  const cost = state.status === 'ok' ? state.value : null;

  return (
    <>
      <CostToolbar>
        <Typography variant="body2" color="textSecondary">
          {isOpen && t('costShared.openMonth')}
        </Typography>
        <MonthSelect
          id="app-cost-month"
          months={months}
          value={month}
          today={today}
          onChange={onMonthChange}
        />
      </CostToolbar>
      {notOffered !== null && (
        <Box mb={2}>
          <Alert severity="info">
            {t('appCost.monthNotOffered' as any, {
              requested: notOffered,
              shown: formatMonth(month, locale),
            })}
          </Alert>
        </Box>
      )}
      <CostGrid>
        <CostCard
          span={2}
          size="large"
          title={t('appCost.title' as any, { app })}
        >
          {state.status === 'loading' && <CardSkeleton />}
          {state.status === 'ok' && state.value === null && (
            <Typography variant="body2" color="textSecondary">
              {t('appCost.noCost' as any, {
                app,
                month: monthPhrase(month, locale),
              })}
            </Typography>
          )}
          {state.status === 'error' && (
            <SectionError
              source={state.error.source}
              status={state.error.status}
              onRetry={retry}
            />
          )}
          {cost && (
            <>
              <AppCostHero
                month={month}
                cost={cost}
                before={costOf(previousMonth(month))}
                isOpen={isOpen}
              />
              <Box mt={2} mb={1}>
                <SplitBar
                  label={t('appCost.barLabel')}
                  unit="usd"
                  parts={appCostGroups(cost).groups.map(({ key, amount }) => ({
                    key,
                    label: t(GROUP_LABEL_KEYS[key]),
                    value: amount,
                    color: colors.group[key],
                  }))}
                />
              </Box>
              <AppCostBreakdown cost={cost} />
            </>
          )}
        </CostCard>
        <CostCard size="large" title={t('adminCost.history.title')}>
          <AppCostHistory
            months={history}
            costOf={costOf}
            today={today}
            month={month}
            onSelectMonth={onMonthChange}
          />
        </CostCard>
      </CostGrid>
      {children}
      {cost && <AppCostNotes cost={cost} />}
    </>
  );
};
