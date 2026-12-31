import { FC, ReactNode } from 'react';
import Box from '@material-ui/core/Box';
import Typography from '@material-ui/core/Typography';
import { useTranslationRef } from '@backstage/core-plugin-api/alpha';
import { costInsightsTranslationRef } from '../../translations';
import { ClusterCost, DatabaseServer } from '../../api/CostPerAppClient';
import {
  CostValue,
  FigureHelp,
  Swatch,
  formatShare,
  useCostColors,
} from '../costShared';

/** What no one used, in money and as a share of the whole. */
export interface Idle {
  cost: number;
  share: number;
  help?: string;
}

export function useClusterIdle(cluster: ClusterCost | undefined): Idle | null {
  const { t } = useTranslationRef(costInsightsTranslationRef);
  if (!cluster?.usage) return null;
  const share = cluster.usage.idle;
  return {
    cost: share * (cluster.machines + cluster.controlPlane),
    share,
    help: t('adminCost.cluster.idleHelp'),
  };
}

export function databaseIdle(server: DatabaseServer): Idle {
  return { cost: server.unused, share: server.unusedShare };
}

export const FIGURES_MAX_WIDTH = 480;

const Figure: FC<{ value: number | null; children: ReactNode }> = ({
  value,
  children,
}) => (
  <Box minWidth={0}>
    <Typography variant="h5" component="p">
      <CostValue value={value} />
    </Typography>
    <Box display="flex" alignItems="center" height={20} style={{ gap: 6 }}>
      {children}
    </Box>
  </Box>
);

/** What the whole costs and, beside it, how much of that was idle. */
export const UsageFigures: FC<{
  hint: string;
  total: number | null;
  idle: Idle | null;
}> = ({ hint, total, idle }) => {
  const { t } = useTranslationRef(costInsightsTranslationRef);
  const colors = useCostColors();
  const label = t('adminCost.cluster.idle');
  return (
    <Box
      display="grid"
      gridTemplateColumns="repeat(2, minmax(0, 1fr))"
      gridGap={16}
      mb={1.5}
      maxWidth={FIGURES_MAX_WIDTH}
    >
      <Figure value={total}>
        <Typography variant="body2" color="textSecondary" noWrap title={hint}>
          {hint}
        </Typography>
      </Figure>
      {idle && (
        <Figure value={idle.cost}>
          <Swatch color={colors.idle} />
          <Typography variant="body2" color="textSecondary" noWrap>
            {`${label} ${formatShare(idle.share, t('costShared.locale'))}`}
          </Typography>
          {idle.help && <FigureHelp label={label} help={idle.help} />}
        </Figure>
      )}
    </Box>
  );
};
