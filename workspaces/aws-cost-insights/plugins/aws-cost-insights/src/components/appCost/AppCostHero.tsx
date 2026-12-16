import { FC } from 'react';
import { CompoundEntityRef } from '@backstage/catalog-model';
import Box from '@material-ui/core/Box';
import Paper from '@material-ui/core/Paper';
import Typography from '@material-ui/core/Typography';
import Alert from '@material-ui/lab/Alert';
import Skeleton from '@material-ui/lab/Skeleton';
import { useTranslationRef } from '@backstage/core-plugin-api/alpha';
import { costInsightsTranslationRef } from '../../translations';
import { AppCost, amountValue } from '../../api/CostPerAppClient';
import {
  CostValue,
  DeltaValue,
  CoverageNote,
  LINE_LABEL_KEYS,
  OpenMonthChip,
} from '../costShared';
import { formatShare } from '../adminCost/AmountText';
import { previousMonth } from '../costShared/format';
import { monthPhrase } from './months';
import { useAppCostMonth } from './useAppCostData';

// The change against the previous closed month. It is hidden while that month
// loads, and when this month has no total to compare.
const AppCostDelta: FC<{
  entityRef: CompoundEntityRef;
  month: string;
  total: number | null;
}> = ({ entityRef, month, total }) => {
  const before = previousMonth(month);
  const { state } = useAppCostMonth(entityRef, before);
  if (total === null) return null;
  if (state.status === 'loading') return <Skeleton width={200} />;
  const previous = state.status === 'ready' ? state.cost.total : null;
  return (
    <DeltaValue current={total} previous={previous} previousMonth={before} />
  );
};

// The summary column: the month's total and its change, then the database and
// files amount in an outlined box.
export const AppCostHero: FC<{
  entityRef: CompoundEntityRef;
  month: string;
  cost: AppCost;
  isOpen: boolean;
}> = ({ entityRef, month, cost, isOpen }) => {
  const { t } = useTranslationRef(costInsightsTranslationRef);
  const locale = t('costShared.locale');
  const unmeasured = cost.lines
    .filter(line => amountValue(line) === null)
    .map(line => t(LINE_LABEL_KEYS[line.key]));
  const period = monthPhrase(month, locale);
  const databaseAndFilesPercent =
    cost.databaseAndFiles !== null && cost.total !== null && cost.total > 0
      ? formatShare(cost.databaseAndFiles / cost.total, locale)
      : null;

  return (
    <Box>
      <Typography variant="h4" component="p" style={{ fontWeight: 700 }}>
        <CostValue value={cost.total} bold />
      </Typography>
      <Box
        display="flex"
        alignItems="center"
        flexWrap="wrap"
        mt={0.5}
        style={{ gap: 8 }}
      >
        <Typography variant="body1" color="textSecondary">
          {isOpen
            ? t('appCost.heroOpen' as any, { month: period })
            : t('appCost.heroClosed' as any, { month: period })}
        </Typography>
        {isOpen && <OpenMonthChip />}
      </Box>
      {!isOpen && (
        <AppCostDelta entityRef={entityRef} month={month} total={cost.total} />
      )}
      <CoverageNote coverage={cost.coverage} style={{ marginTop: 8 }} />
      <Typography
        variant="body2"
        color="textSecondary"
        style={{ marginTop: 8 }}
      >
        {t('appCost.platformNote')}
      </Typography>
      {cost.total === null && (
        <Box mt={1}>
          <Alert severity="warning">
            {t('costShared.incomplete' as any, {
              lines: unmeasured.join(', '),
            })}
          </Alert>
        </Box>
      )}
      <Box mt={3}>
        <Paper variant="outlined">
          <Box p={2}>
            <Typography variant="body1">
              {t('appCost.databaseAndFilesLabel')}
            </Typography>
            <Typography variant="body1">
              <CostValue value={cost.databaseAndFiles} bold />
            </Typography>
            {databaseAndFilesPercent !== null && (
              <Typography variant="body2" color="textSecondary">
                {t('appCost.percentOfTotal' as any, {
                  percent: databaseAndFilesPercent,
                })}
              </Typography>
            )}
            <Typography variant="body2" color="textSecondary">
              {t('appCost.databaseAndFilesHint')}
            </Typography>
          </Box>
        </Paper>
      </Box>
    </Box>
  );
};
