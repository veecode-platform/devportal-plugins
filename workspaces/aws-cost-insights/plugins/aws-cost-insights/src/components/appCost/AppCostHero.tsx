import { FC } from 'react';
import Box from '@material-ui/core/Box';
import Typography from '@material-ui/core/Typography';
import Alert from '@material-ui/lab/Alert';
import Skeleton from '@material-ui/lab/Skeleton';
import { useTranslationRef } from '@backstage/core-plugin-api/alpha';
import { costInsightsTranslationRef } from '../../translations';
import {
  AppCost,
  comparableTotal,
  unmeasuredAppLines,
} from '../../api/CostPerAppClient';
import {
  CostValue,
  DeltaValue,
  CoverageNote,
  LINE_LABEL_KEYS,
  Load,
  monthPhrase,
  previousMonth,
} from '../costShared';

// The change against the month before. It is hidden when this month has no
// total to compare.
const AppCostDelta: FC<{
  month: string;
  cost: AppCost;
  before: Load<AppCost | null>;
}> = ({ month, cost, before }) => {
  if (cost.total === null) return null;
  if (before.status === 'loading') return <Skeleton width={200} />;
  const previous =
    before.status === 'ok' && before.value
      ? comparableTotal(
          before.value.total,
          unmeasuredAppLines(before.value),
          unmeasuredAppLines(cost),
        )
      : null;
  return (
    <DeltaValue
      current={cost.total}
      previous={previous}
      previousMonth={previousMonth(month)}
    />
  );
};

// The month's total and its change.
export const AppCostHero: FC<{
  month: string;
  cost: AppCost;
  before: Load<AppCost | null>;
  isOpen: boolean;
}> = ({ month, cost, before, isOpen }) => {
  const { t } = useTranslationRef(costInsightsTranslationRef);
  const locale = t('costShared.locale');
  const period = monthPhrase(month, locale);

  return (
    <Box>
      <Box
        display="flex"
        alignItems="baseline"
        flexWrap="wrap"
        style={{ gap: '0 8px' }}
      >
        <Typography variant="h4" component="p">
          <CostValue value={cost.total} />
        </Typography>
        <Typography variant="body2" color="textSecondary">
          {isOpen
            ? t('appCost.heroOpen' as any, { month: period })
            : t('appCost.heroClosed' as any, { month: period })}
        </Typography>
      </Box>
      {!isOpen && <AppCostDelta month={month} cost={cost} before={before} />}
      {cost.total === null && (
        <Box mt={1}>
          <Alert severity="warning">
            {t('costShared.incomplete' as any, {
              lines: unmeasuredAppLines(cost)
                .map(key => t(LINE_LABEL_KEYS[key]))
                .join(', '),
            })}
          </Alert>
        </Box>
      )}
    </Box>
  );
};

// Under the cards: what the total leaves out, and how much of the month was
// measured.
export const AppCostNotes: FC<{ cost: AppCost }> = ({ cost }) => {
  const { t } = useTranslationRef(costInsightsTranslationRef);
  const unmeasured = unmeasuredAppLines(cost)
    .map(key => t(LINE_LABEL_KEYS[key]))
    .join(', ');
  return (
    <Box mt={2}>
      <Typography variant="body2" color="textSecondary">
        {t('appCost.platformNote')}
      </Typography>
      <CoverageNote
        coverage={cost.coverage}
        leftOut={
          cost.total !== null && unmeasured !== ''
            ? t('costShared.leftOut' as any, { lines: unmeasured })
            : null
        }
      />
    </Box>
  );
};
