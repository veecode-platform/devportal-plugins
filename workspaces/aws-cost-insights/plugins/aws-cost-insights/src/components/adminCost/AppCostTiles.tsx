import { FC, ReactNode } from 'react';
import Box from '@material-ui/core/Box';
import Typography from '@material-ui/core/Typography';
import Skeleton from '@material-ui/lab/Skeleton';
import { useTranslationRef } from '@backstage/core-plugin-api/alpha';
import { costInsightsTranslationRef } from '../../translations';
import { CostPerAppTable } from '../../api/CostPerAppClient';
import { DeltaValue } from '../costShared';
import { AmountText, formatShare } from './AmountText';
import {
  assignedTotal,
  clusterTotal,
  databaseAndFilesTotal,
  shareOf,
} from './appCostModel';

type Props = {
  previousMonth: string;
  closed: boolean;
  table: CostPerAppTable | null;
  loading: boolean;
  previousBill: number | null;
  previousLoading: boolean;
};

const Tile: FC<{ label: string; value: ReactNode; caption?: ReactNode }> = ({
  label,
  value,
  caption,
}) => (
  <Box style={{ flex: '1 1 160px', minWidth: 160 }}>
    <Typography
      variant="caption"
      color="textSecondary"
      style={{ textTransform: 'uppercase' }}
    >
      {label}
    </Typography>
    <Typography variant="h6" component="div" style={{ fontWeight: 700 }}>
      {value}
    </Typography>
    {caption && (
      <Typography variant="body2" color="textSecondary" component="div">
        {caption}
      </Typography>
    )}
  </Box>
);

// A tile with no table shows the explained dash, so an error never reads as zero.
export const AppCostTiles: FC<Props> = ({
  previousMonth,
  closed,
  table,
  loading,
  previousBill,
  previousLoading,
}) => {
  const { t } = useTranslationRef(costInsightsTranslationRef);
  const locale = t('costShared.locale');

  const bill = table?.bill ?? null;
  const assigned = table ? assignedTotal(table.rows) : null;
  // Older backends send no platform figure, so the tile is left out.
  const hasPlatform = table === null || table.platform !== undefined;
  const platform = table?.platform?.total ?? null;
  const unassigned = table ? table.unassigned.total : null;
  const databaseAndFiles = table ? databaseAndFilesTotal(table.rows) : null;
  const cluster = table ? clusterTotal(table.rows) : null;

  const ofBill = (part: number | null) => {
    const share = shareOf(part, bill ?? 0);
    return share === null
      ? undefined
      : t('adminCost.tiles.ofBill' as any, {
          percent: formatShare(share, locale),
        });
  };

  const value = (amount: number | null) =>
    loading ? <Skeleton width={96} /> : <AmountText value={amount} bold />;

  return (
    <Box display="flex" flexWrap="wrap" mb={3} style={{ gap: 24 }}>
      <Tile
        label={t('adminCost.tiles.bill')}
        value={value(bill)}
        caption={
          closed && table && !previousLoading ? (
            <DeltaValue
              current={bill}
              previous={previousBill}
              previousMonth={previousMonth}
            />
          ) : undefined
        }
      />
      <Tile
        label={t('adminCost.tiles.assigned')}
        value={value(assigned)}
        caption={ofBill(assigned)}
      />
      {hasPlatform && (
        <Tile
          label={t('adminCost.platform')}
          value={value(platform)}
          caption={ofBill(platform)}
        />
      )}
      <Tile
        label={t('adminCost.unassigned')}
        value={value(unassigned)}
        caption={ofBill(unassigned)}
      />
      <Tile
        label={t('adminCost.tiles.databaseAndFiles')}
        value={value(databaseAndFiles)}
      />
      <Tile label={t('adminCost.tiles.cluster')} value={value(cluster)} />
    </Box>
  );
};
