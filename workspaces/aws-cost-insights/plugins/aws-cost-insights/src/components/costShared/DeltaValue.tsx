import { FC } from 'react';
import Box from '@material-ui/core/Box';
import Typography from '@material-ui/core/Typography';
import TrendingUpIcon from '@material-ui/icons/TrendingUp';
import TrendingDownIcon from '@material-ui/icons/TrendingDown';
import TrendingFlatIcon from '@material-ui/icons/TrendingFlat';
import { useTranslationRef } from '@backstage/core-plugin-api/alpha';
import { costInsightsTranslationRef } from '../../translations';
import { describeDelta, formatUsd, monthPhrase } from './format';

const DELTA_ICONS = {
  up: TrendingUpIcon,
  down: TrendingDownIcon,
  same: TrendingFlatIcon,
  none: TrendingFlatIcon,
} as const;

// The change against the previous closed month, in dollars. A rise is not
// colored as bad, because more cost can mean more use.
export const DeltaValue: FC<{
  current: number | null;
  previous: number | null;
  previousMonth: string;
}> = ({ current, previous, previousMonth }) => {
  const { t } = useTranslationRef(costInsightsTranslationRef);
  const locale = t('costShared.locale');
  const delta = describeDelta(current, previous);
  const month = monthPhrase(previousMonth, locale);
  const key = `costShared.delta.${delta.kind}`;
  const Icon = DELTA_ICONS[delta.kind];
  return (
    <Box display="flex" alignItems="center" style={{ gap: 4 }}>
      <Icon fontSize="small" color="action" />
      <Typography variant="body2" color="textSecondary">
        {delta.kind === 'up' || delta.kind === 'down'
          ? t(key as any, { amount: formatUsd(delta.amount, locale), month })
          : t(key as any, { month })}
      </Typography>
    </Box>
  );
};
