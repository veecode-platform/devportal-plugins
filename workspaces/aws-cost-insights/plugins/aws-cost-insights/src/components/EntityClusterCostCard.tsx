/* eslint-disable no-nested-ternary -- já falhavam neste arquivo antes do bump para o 1.54.9 */
import { FC, useState, useEffect } from 'react';
import Box from '@material-ui/core/Box';
import ButtonBase from '@material-ui/core/ButtonBase';
import Card from '@material-ui/core/Card';
import CardContent from '@material-ui/core/CardContent';
import CircularProgress from '@material-ui/core/CircularProgress';
import LinearProgress from '@material-ui/core/LinearProgress';
import Table from '@material-ui/core/Table';
import TableBody from '@material-ui/core/TableBody';
import TableCell from '@material-ui/core/TableCell';
import TableHead from '@material-ui/core/TableHead';
import TableRow from '@material-ui/core/TableRow';
import Tooltip from '@material-ui/core/Tooltip';
import Typography from '@material-ui/core/Typography';
import Alert from '@material-ui/lab/Alert';
import StorageIcon from '@material-ui/icons/Storage';
import {
  useApi,
  discoveryApiRef,
  fetchApiRef,
} from '@backstage/core-plugin-api';
import { useEntity } from '@backstage/plugin-catalog-react';
import { useTranslationRef } from '@backstage/core-plugin-api/alpha';
import { costInsightsTranslationRef } from '../translations';
import {
  clusterAggregate,
  CLUSTER_WINDOW,
  fetchOpenCostAllocations,
  findClusterAllocation,
  OpenCostAllocation,
} from '../api/OpenCostClient';

function usd(value: number | undefined): string {
  return typeof value === 'number' ? `$${value.toFixed(2)}` : '—';
}

export const EntityClusterCostCard: FC = () => {
  const { entity } = useEntity();
  const discoveryApi = useApi(discoveryApiRef);
  const fetchApi = useApi(fetchApiRef);
  const { t } = useTranslationRef(costInsightsTranslationRef);

  const [clusterCost, setClusterCost] = useState<OpenCostAllocation | null>(
    null,
  );
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let mounted = true;
    async function loadClusterCosts() {
      setLoading(true);
      setError(null);
      try {
        const allocations = await fetchOpenCostAllocations(
          discoveryApi,
          fetchApi,
          CLUSTER_WINDOW,
          clusterAggregate(entity),
          true,
        );
        if (mounted) {
          setClusterCost(findClusterAllocation(allocations, entity));
        }
      } catch (err: any) {
        if (mounted) {
          setError(err?.message || t('clusterCard.fetchErrorFallback'));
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
  const efficiency = clusterCost?.totalEfficiency ?? clusterCost?.cpuEfficiency;
  const efficiencyPercent = efficiency === undefined ? null : efficiency * 100;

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

          {error ? (
            <Alert severity="warning">
              {t('clusterCard.errorFetching' as any, { error })}
            </Alert>
          ) : loading ? (
            <Box display="flex" justifyContent="center" p={3}>
              <CircularProgress />
            </Box>
          ) : clusterCost ? (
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
                  <TableCell align="right">
                    {usd(clusterCost.cpuCost)}
                  </TableCell>
                  <TableCell align="right">
                    {usd(clusterCost.ramCost)}
                  </TableCell>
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
                            color={
                              efficiencyPercent < 20 ? 'secondary' : 'primary'
                            }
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
          ) : (
            <Typography variant="body2" color="textSecondary">
              {t('entityClusterCard.noWorkload')}
            </Typography>
          )}
        </CardContent>
      </Card>
    </Box>
  );
};
