import { FC, useMemo, useState } from 'react';
import { CompoundEntityRef } from '@backstage/catalog-model';
import Box from '@material-ui/core/Box';
import Card from '@material-ui/core/Card';
import CardContent from '@material-ui/core/CardContent';
import Grid from '@material-ui/core/Grid';
import Typography from '@material-ui/core/Typography';
import Alert from '@material-ui/lab/Alert';
import Skeleton from '@material-ui/lab/Skeleton';
import ToggleButton from '@material-ui/lab/ToggleButton';
import ToggleButtonGroup from '@material-ui/lab/ToggleButtonGroup';
import { useTranslationRef } from '@backstage/core-plugin-api/alpha';
import { costInsightsTranslationRef } from '../../translations';
import {
  isOpenMonth,
  lastClosedMonth,
  recentMonths,
} from '../../api/CostPerAppClient';
import { MonthSelect, SectionError, formatMonth } from '../costShared';
import { AppCostBreakdown } from './AppCostBreakdown';
import { AppCostHero } from './AppCostHero';
import { AppCostHistory } from './AppCostHistory';
import { AppCostStrip } from './AppCostStrip';
import { monthPhrase } from './months';
import { useAppCostMonth } from './useAppCostData';

type View = 'month' | 'history';

const AppCostThisMonth: FC<{
  entityRef: CompoundEntityRef;
  app: string;
  month: string;
  isOpen: boolean;
}> = ({ entityRef, app, month, isOpen }) => {
  const { t } = useTranslationRef(costInsightsTranslationRef);
  const { state, retry } = useAppCostMonth(entityRef, month);

  if (state.status === 'loading') {
    return (
      <Box>
        <Skeleton variant="text" width={200} height={56} />
        <Skeleton variant="rect" height={180} />
      </Box>
    );
  }
  if (state.status === 'no-cost') {
    return (
      <Typography variant="body2" color="textSecondary">
        {t('appCost.noCost' as any, {
          app,
          month: monthPhrase(month, t('costShared.locale')),
        })}
      </Typography>
    );
  }
  if (state.status === 'error') {
    return <SectionError source={state.source} onRetry={retry} />;
  }
  return (
    <Grid container spacing={3}>
      <Grid item xs={12} md={4}>
        <AppCostHero
          entityRef={entityRef}
          month={month}
          cost={state.cost}
          isOpen={isOpen}
        />
        <AppCostStrip cost={state.cost} />
      </Grid>
      <Grid item xs={12} md={8}>
        <AppCostBreakdown cost={state.cost} />
      </Grid>
    </Grid>
  );
};

// The entity ref reaches the backend; the app name is only shown.
export const AppCostMonthCard: FC<{
  entityRef: CompoundEntityRef;
  app: string;
  today: Date;
  month: string;
  notOffered: string | null;
  onMonthChange: (month: string) => void;
}> = ({ entityRef, app, today, month, notOffered, onMonthChange }) => {
  const { t } = useTranslationRef(costInsightsTranslationRef);
  const locale = t('costShared.locale');
  const [view, setView] = useState<View>('month');
  const months = useMemo(() => recentMonths(today, 7), [today]);
  const lastClosed = lastClosedMonth(today);

  return (
    <Card variant="outlined" style={{ marginBottom: 24 }}>
      <CardContent>
        <Box
          display="flex"
          justifyContent="space-between"
          alignItems="center"
          flexWrap="wrap"
          mb={2}
          style={{ gap: 16 }}
        >
          <Typography variant="h6" color="textPrimary">
            {t('appCost.title' as any, { app })}
          </Typography>
          <MonthSelect
            id="app-cost-month"
            months={months}
            value={month}
            today={today}
            onChange={onMonthChange}
          />
        </Box>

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

        <Box mb={2}>
          <ToggleButtonGroup
            size="small"
            exclusive
            value={view}
            aria-label={t('appCost.viewLabel')}
            onChange={(_, next: View | null) => {
              if (next) setView(next);
            }}
          >
            <ToggleButton value="month">{t('appCost.viewMonth')}</ToggleButton>
            <ToggleButton value="history">
              {t('appCost.viewHistory')}
            </ToggleButton>
          </ToggleButtonGroup>
        </Box>

        {view === 'history' ? (
          <AppCostHistory
            entityRef={entityRef}
            app={app}
            lastClosed={lastClosed}
            onSelectMonth={selected => {
              onMonthChange(selected);
              setView('month');
            }}
          />
        ) : (
          <AppCostThisMonth
            entityRef={entityRef}
            app={app}
            month={month}
            isOpen={isOpenMonth(month, today)}
          />
        )}
      </CardContent>
    </Card>
  );
};
