import { FC, useState, useEffect } from 'react';
import {
  Box,
  ButtonBase,
  Card,
  CardContent,
  CircularProgress,
  LinearProgress,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  Tooltip,
  Typography,
} from '@material-ui/core';
import Alert from '@material-ui/lab/Alert';
import StorageIcon from '@material-ui/icons/Storage';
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

function usd(value: number | null | undefined): string {
  return typeof value === 'number' ? `$${value.toFixed(2)}` : '—';
}

// Why the card shows no figures: the cost is off on this portal, the caller may
// not read it, or the read failed.
type Failure =
  | { kind: 'off' }
  | { kind: 'forbidden' }
  | { kind: 'error'; message: string };

export const EntityClusterCostCard: FC = () => {
  const { entity } = useEntity();
  const discoveryApi = useApi(discoveryApiRef);
  const fetchApi = useApi(fetchApiRef);
  const { t } = useTranslationRef(costInsightsTranslationRef);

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
  const efficiencyPercent = efficiency === null ? null : efficiency * 100;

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
      return (
        <Box display="flex" justifyContent="center" p={3}>
          <CircularProgress />
        </Box>
      );
    }
    if (!clusterCost) {
      return (
        <Typography variant="body2" color="textSecondary">
          {t('entityClusterCard.noWorkload')}
        </Typography>
      );
    }
    return (
      <Table size="small">
        <TableHead>
          <TableRow>
            <TableCell>
              <strong>{t('clusterCard.workloadHeader')}</strong>
            </TableCell>
            <TableCell align="right">
              <strong>{t('entityClusterCard.cpuCostHeader')}</strong>
            </TableCell>
            <TableCell align="right">
              <strong>{t('entityClusterCard.ramCostHeader')}</strong>
            </TableCell>
            <TableCell align="right">
              <strong>{t('entityClusterCard.totalHeader')}</strong>
            </TableCell>
            <TableCell align="right">
              <strong>{t('clusterCard.efficiencyHeader')}</strong>
            </TableCell>
          </TableRow>
        </TableHead>
        <TableBody>
          <TableRow hover>
            <TableCell>{clusterCost.name}</TableCell>
            <TableCell align="right">{usd(clusterCost.cpuCost)}</TableCell>
            <TableCell align="right">{usd(clusterCost.ramCost)}</TableCell>
            <TableCell align="right">
              <strong>{usd(clusterCost.totalCost)}</strong>
            </TableCell>
            <TableCell align="right">
              {efficiencyPercent === null ? (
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
                      value={Math.min(efficiencyPercent, 100)}
                      color={efficiencyPercent < 20 ? 'secondary' : 'primary'}
                    />
                  </Box>
                  <Typography variant="body2" style={{ fontWeight: 600 }}>
                    {efficiencyPercent.toFixed(1)}%
                  </Typography>
                </Box>
              )}
            </TableCell>
          </TableRow>
        </TableBody>
      </Table>
    );
  }

  return (
    <Box mt={3}>
      <Card variant="outlined">
        <CardContent>
          <Box display="flex" alignItems="center" mb={2}>
            <StorageIcon color="primary" style={{ marginRight: 8 }} />
            <div>
              <Typography variant="h6" color="textPrimary">
                {t('clusterCard.title')}
              </Typography>
              <Typography variant="body2" color="textSecondary">
                {t('clusterCard.subtitle')}
              </Typography>
            </div>
          </Box>

          {renderBody()}
        </CardContent>
      </Card>
    </Box>
  );
};
