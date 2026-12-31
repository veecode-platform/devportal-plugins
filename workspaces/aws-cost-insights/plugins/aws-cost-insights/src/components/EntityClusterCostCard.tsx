import { FC, useState, useEffect } from 'react';
import Box from '@material-ui/core/Box';
import ButtonBase from '@material-ui/core/ButtonBase';
import LinearProgress from '@material-ui/core/LinearProgress';
import Table from '@material-ui/core/Table';
import TableBody from '@material-ui/core/TableBody';
import TableCell from '@material-ui/core/TableCell';
import TableHead from '@material-ui/core/TableHead';
import TableRow from '@material-ui/core/TableRow';
import Tooltip from '@material-ui/core/Tooltip';
import Typography from '@material-ui/core/Typography';
import Alert from '@material-ui/lab/Alert';
import {
  useApi,
  discoveryApiRef,
  fetchApiRef,
} from '@backstage/core-plugin-api';
import { getCompoundEntityRef } from '@backstage/catalog-model';
import { useEntity } from '@backstage/plugin-catalog-react';
import { useTranslationRef } from '@backstage/core-plugin-api/alpha';
import { costInsightsTranslationRef } from '../translations';
import {
  ClusterAllocation,
  fetchEntityClusterCost,
  isClusterCostForbidden,
  isClusterCostOff,
} from '../api/OpenCostClient';
import {
  CardSkeleton,
  CostCard,
  ScrollArea,
  TABULAR_NUMS,
  formatShare,
  formatUsd,
} from './costShared';

// Why the card shows no figures: the cost is off on this portal, the caller may
// not read it, or the read failed.
type Failure =
  | { kind: 'off' }
  | { kind: 'forbidden' }
  | { kind: 'error'; message: string };

/**
 * The entity's cost in the platform cluster, over the last 7 days. It sits under
 * the month on the app's Costs tab, for holders of the cost read permission.
 */
export const EntityClusterCostCard: FC = () => {
  const { entity } = useEntity();
  const discoveryApi = useApi(discoveryApiRef);
  const fetchApi = useApi(fetchApiRef);
  const { t } = useTranslationRef(costInsightsTranslationRef);
  const locale = t('costShared.locale');

  const [clusterCost, setClusterCost] = useState<ClusterAllocation | null>(
    null,
  );
  const [loading, setLoading] = useState(true);
  const [failure, setFailure] = useState<Failure | null>(null);

  useEffect(() => {
    let mounted = true;
    async function loadClusterCosts() {
      setLoading(true);
      setFailure(null);
      try {
        // The backend reads the namespace or label from this entity; the browser
        // sends only the entity reference.
        const { allocation } = await fetchEntityClusterCost(
          discoveryApi,
          fetchApi,
          getCompoundEntityRef(entity),
        );
        if (mounted) {
          setClusterCost(allocation);
        }
      } catch (err: any) {
        if (mounted) {
          if (isClusterCostOff(err)) {
            setFailure({ kind: 'off' });
          } else if (isClusterCostForbidden(err)) {
            setFailure({ kind: 'forbidden' });
          } else {
            setFailure({
              kind: 'error',
              message: err?.message || t('clusterCard.fetchErrorFallback'),
            });
          }
        }
      } finally {
        if (mounted) setLoading(false);
      }
    }
    loadClusterCosts();
    return () => {
      mounted = false;
    };
  }, [discoveryApi, fetchApi, entity, t]);

  // The cluster answer is not validated on arrival, so a missing figure shows a
  // dash and never a zero.
  const efficiency = clusterCost?.efficiency ?? null;
  const money = (value: number | null | undefined) =>
    typeof value === 'number' ? formatUsd(value, locale) : '—';

  // One branch per state, so each reads on its own: off, forbidden, failed,
  // loading, the figures, or no workload.
  function renderBody() {
    if (failure?.kind === 'off') {
      return (
        <Typography variant="body2" color="textSecondary">
          {t('clusterCard.off')}
        </Typography>
      );
    }
    if (failure?.kind === 'forbidden') {
      return <Alert severity="info">{t('clusterCard.needsPermission')}</Alert>;
    }
    if (failure?.kind === 'error') {
      return (
        <Alert severity="warning">
          {t('clusterCard.errorFetching' as any, { error: failure.message })}
        </Alert>
      );
    }
    if (loading) {
      return <CardSkeleton />;
    }
    if (!clusterCost) {
      return (
        <Typography variant="body2" color="textSecondary">
          {t('entityClusterCard.noWorkload')}
        </Typography>
      );
    }
    return (
      <ScrollArea>
        <Table size="small">
          <TableHead>
            <TableRow>
              <TableCell>{t('clusterCard.workloadHeader')}</TableCell>
              <TableCell align="right">
                {t('entityClusterCard.cpuCostHeader')}
              </TableCell>
              <TableCell align="right">
                {t('entityClusterCard.ramCostHeader')}
              </TableCell>
              <TableCell align="right">
                {t('entityClusterCard.totalHeader')}
              </TableCell>
              <TableCell align="right">
                {t('clusterCard.efficiencyHeader')}
              </TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            <TableRow hover>
              <TableCell>{clusterCost.name}</TableCell>
              <TableCell align="right">{money(clusterCost.cpuCost)}</TableCell>
              <TableCell align="right">{money(clusterCost.ramCost)}</TableCell>
              <TableCell
                align="right"
                style={{ fontWeight: 700, ...TABULAR_NUMS }}
              >
                {money(clusterCost.totalCost)}
              </TableCell>
              <TableCell align="right">
                {efficiency === null ? (
                  <Tooltip title={t('clusterCard.efficiencyUnmeasured')}>
                    <ButtonBase
                      disableRipple
                      aria-label={t('clusterCard.efficiencyUnmeasured')}
                    >
                      —
                    </ButtonBase>
                  </Tooltip>
                ) : (
                  <Box
                    display="flex"
                    alignItems="center"
                    justifyContent="flex-end"
                  >
                    <Box width={60} mr={1}>
                      <LinearProgress
                        variant="determinate"
                        value={Math.min(efficiency * 100, 100)}
                        color={efficiency * 100 < 20 ? 'secondary' : 'primary'}
                      />
                    </Box>
                    <Typography variant="body2" style={{ fontWeight: 600 }}>
                      {formatShare(efficiency, locale)}
                    </Typography>
                  </Box>
                )}
              </TableCell>
            </TableRow>
          </TableBody>
        </Table>
      </ScrollArea>
    );
  }

  return (
    <CostCard span={3} size="small" title={t('clusterCard.title')}>
      <Typography variant="body2" color="textSecondary">
        {t('clusterCard.subtitle')}
      </Typography>
      <Box mt={2}>{renderBody()}</Box>
    </CostCard>
  );
};
