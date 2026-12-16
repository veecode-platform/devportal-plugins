import { FC } from 'react';
import Box from '@material-ui/core/Box';
import Typography from '@material-ui/core/Typography';
import TrendingUpIcon from '@material-ui/icons/TrendingUp';
import TrendingDownIcon from '@material-ui/icons/TrendingDown';
import TrendingFlatIcon from '@material-ui/icons/TrendingFlat';
import { useTranslationRef } from '@backstage/core-plugin-api/alpha';
import { costInsightsTranslationRef } from '../../translations';
import { formatUsd } from '../../api/CostPerAppClient';
import { describeDelta, formatMonth, formatMonthShort } from './format';

const DELTA_ICONS = {
  up: TrendingUpIcon,
  down: TrendingDownIcon,
  same: TrendingFlatIcon,
  none: TrendingFlatIcon,
} as const;

// The change against the previous closed month, in dollars. A rise is not
// colored as bad, because more cost can mean more use. The compact form is
// one line of text for dense tables.
export const DeltaValue: FC<{
  current: number | null;
  previous: number | null;
  previousMonth: string;
  compact?: boolean;
}> = ({ current, previous, previousMonth, compact = false }) => {
  const { t } = useTranslationRef(costInsightsTranslationRef);
  const locale = t('costShared.locale');
  const delta = describeDelta(current, previous);
  const month = compact
    ? formatMonthShort(previousMonth, locale)
    : formatMonth(previousMonth, locale);
  const key = compact
    ? `costShared.delta.${delta.kind}Short`
    : `costShared.delta.${delta.kind}`;
  const text =
    delta.kind === 'up' || delta.kind === 'down'
      ? t(key as any, { amount: formatUsd(delta.amount), month })
      : t(key as any, { month });

  if (compact) {
    return (
      <Typography
        variant="caption"
        color="textSecondary"
        component="div"
        style={{ whiteSpace: 'nowrap' }}
      >
        {text}
      </Typography>
    );
  }

  const Icon = DELTA_ICONS[delta.kind];
  return (
    <Box display="flex" alignItems="center" style={{ gap: 4 }}>
      <Icon fontSize="small" color="action" />
      <Typography variant="body2" color="textSecondary">
        {text}
      </Typography>
    </Box>
  );
};
