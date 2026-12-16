import { FC, Fragment } from 'react';
import Box from '@material-ui/core/Box';
import Typography from '@material-ui/core/Typography';
import { useTranslationRef } from '@backstage/core-plugin-api/alpha';
import { costInsightsTranslationRef } from '../../translations';
import { AppCost } from '../../api/CostPerAppClient';
import { formatShare } from '../adminCost/AmountText';
import {
  CostValue,
  GROUP_LABEL_KEYS,
  TABULAR_NUMS,
  useCostColors,
} from '../costShared';
import { appCostGroups } from './groups';

// One bar split by group. Each segment grows in proportion to its amount, so
// the gaps take the same share of the bar from every segment. The legend under
// the bar carries the figures, so the bar is hidden from assistive technology.
// Shown only when every group is measured and the total is above zero.
export const AppCostStrip: FC<{ cost: AppCost }> = ({ cost }) => {
  const { t } = useTranslationRef(costInsightsTranslationRef);
  const colors = useCostColors();
  const locale = t('costShared.locale');
  const { groups, shareTotal: total } = appCostGroups(cost);
  if (total === null) return null;

  const segments = groups.flatMap(group =>
    group.amount === null ? [] : [{ key: group.key, amount: group.amount }],
  );
  const drawn = segments.filter(segment => segment.amount > 0);

  return (
    <Box mt={3}>
      <Box
        display="flex"
        height={12}
        borderRadius={4}
        overflow="hidden"
        style={{ gap: 2 }}
        aria-hidden="true"
      >
        {drawn.map(segment => (
          <Box
            key={segment.key}
            flex={segment.amount}
            bgcolor={colors.group[segment.key]}
          />
        ))}
      </Box>
      <Box
        mt={1.5}
        style={{
          display: 'grid',
          gridTemplateColumns: 'auto 1fr auto auto',
          alignItems: 'center',
          columnGap: 8,
          rowGap: 6,
        }}
      >
        {segments.map(segment => (
          <Fragment key={segment.key}>
            <Box
              width={10}
              height={10}
              borderRadius={2}
              bgcolor={colors.group[segment.key]}
              aria-hidden="true"
            />
            <Typography variant="body2">
              {t(GROUP_LABEL_KEYS[segment.key])}
            </Typography>
            <Box textAlign="right">
              <CostValue value={segment.amount} />
            </Box>
            <Typography
              variant="body2"
              color="textSecondary"
              align="right"
              style={{ ...TABULAR_NUMS, minWidth: 56 }}
            >
              {formatShare(segment.amount / total, locale)}
            </Typography>
          </Fragment>
        ))}
      </Box>
    </Box>
  );
};
