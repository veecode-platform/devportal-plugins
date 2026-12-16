import { useEffect, useState, FC } from 'react';
import Box from '@material-ui/core/Box';
import Card from '@material-ui/core/Card';
import CardContent from '@material-ui/core/CardContent';
import Divider from '@material-ui/core/Divider';
import Typography from '@material-ui/core/Typography';
import Skeleton from '@material-ui/lab/Skeleton';
import {
  useApi,
  discoveryApiRef,
  fetchApiRef,
} from '@backstage/core-plugin-api';
import { useTranslationRef } from '@backstage/core-plugin-api/alpha';
import { costInsightsTranslationRef } from '../translations';
import {
  fetchOpenCostAllocations,
  OpenCostAllocation,
} from '../api/OpenCostClient';
import { formatUsd } from '../api/CostPerAppClient';
import { SectionError, TABULAR_NUMS } from './costShared';

type Yesterday = { spend: number; efficiency: number | null };

// Yesterday only: the day is complete, so no month is projected from it. An
// empty answer is not a measured zero, so it returns null.
export function yesterdayFigures(
  allocations: Record<string, OpenCostAllocation>,
): Yesterday | null {
  const values = Object.values(allocations);
  if (values.length === 0) return null;
  const spend = values.reduce((acc, a) => acc + (a.totalCost || 0), 0);
  const active = values.filter(a => (a.totalCost || 0) > 0);
  const efficiency =
    active.length === 0
      ? null
      : active.reduce(
          (acc, a) => acc + (a.totalEfficiency || a.cpuEfficiency || 0) * 100,
          0,
        ) / active.length;
  return { spend, efficiency };
}

export const GlobalClusterCostCard: FC = () => {
  const discoveryApi = useApi(discoveryApiRef);
  const fetchApi = useApi(fetchApiRef);
  const { t } = useTranslationRef(costInsightsTranslationRef);
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<{
    attempt: number;
    figures: Yesterday | null;
  } | null>(null);

  useEffect(() => {
    let mounted = true;
    fetchOpenCostAllocations(discoveryApi, fetchApi, 'yesterday', 'namespace')
      .then(allocations => {
        if (mounted) {
          setResult({ attempt, figures: yesterdayFigures(allocations) });
        }
      })
      .catch(() => {
        if (mounted) setResult({ attempt, figures: null });
      });
    return () => {
      mounted = false;
    };
  }, [discoveryApi, fetchApi, attempt]);

  const current = result?.attempt === attempt ? result : null;
  const loading = current === null;
  const figures = current?.figures ?? null;
  const spendText = figures ? formatUsd(figures.spend) : '—';
  const efficiencyText =
    figures && figures.efficiency !== null
      ? `${figures.efficiency.toFixed(1)}%`
      : '—';

  return (
    <Card variant="outlined">
      <CardContent>
        <Typography variant="h6" color="textPrimary">
          {t('globalCluster.title')}
        </Typography>
        <Typography variant="body2" color="textSecondary">
          {t('globalCluster.subtitle')}
        </Typography>

        <Box
          display="flex"
          alignItems="baseline"
          flexWrap="wrap"
          mt={2}
          p={1.5}
          bgcolor="action.hover"
          borderRadius={6}
          style={{ gap: 24 }}
        >
          <div>
            <Typography
              variant="caption"
              color="textSecondary"
              style={{ textTransform: 'uppercase' }}
            >
              {t('globalCluster.spend')}
            </Typography>
            <Typography
              variant="h5"
              color="primary"
              style={{ fontWeight: 700, ...TABULAR_NUMS }}
            >
              {loading ? <Skeleton width={96} /> : spendText}
            </Typography>
          </div>
          <Divider orientation="vertical" flexItem />
          <div>
            <Typography
              variant="caption"
              color="textSecondary"
              style={{ textTransform: 'uppercase' }}
            >
              {t('globalCluster.efficiency')}
            </Typography>
            <Typography
              variant="h5"
              style={{ fontWeight: 700, ...TABULAR_NUMS }}
            >
              {loading ? <Skeleton width={72} /> : efficiencyText}
            </Typography>
          </div>
        </Box>

        {!loading && figures === null && (
          <Box mt={2}>
            <SectionError
              message={t('globalCluster.error')}
              onRetry={() => setAttempt(n => n + 1)}
            />
          </Box>
        )}
      </CardContent>
    </Card>
  );
};
