import React, { useEffect, useState } from 'react';
import { Box, Card, CardContent, Divider, Typography } from '@material-ui/core';
import Alert from '@material-ui/lab/Alert';
import Skeleton from '@material-ui/lab/Skeleton';
import {
  useApi,
  discoveryApiRef,
  fetchApiRef,
} from '@backstage/core-plugin-api';
import { useTranslationRef } from '@backstage/core-plugin-api/alpha';
import { costInsightsTranslationRef } from '../translations';
import {
  fetchYesterdayClusterSpend,
  isClusterCostForbidden,
  isClusterCostOff,
} from '../api/OpenCostClient';
import { formatUsd } from '../api/CostPerAppClient';
import { SectionError, TABULAR_NUMS } from './costShared';

// What the card can show: yesterday's figures, or why it has none. An empty
// answer from the backend is not a measured zero, so it is an error.
type Outcome =
  | { kind: 'figures'; spend: number; efficiency: number | null }
  | { kind: 'off' | 'forbidden' | 'error' };

function failureOf(error: unknown): 'off' | 'forbidden' | 'error' {
  if (isClusterCostOff(error)) return 'off';
  if (isClusterCostForbidden(error)) return 'forbidden';
  return 'error';
}

export const GlobalClusterCostCard: React.FC = () => {
  const discoveryApi = useApi(discoveryApiRef);
  const fetchApi = useApi(fetchApiRef);
  const { t } = useTranslationRef(costInsightsTranslationRef);
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<{
    attempt: number;
    outcome: Outcome;
  } | null>(null);

  useEffect(() => {
    let mounted = true;
    fetchYesterdayClusterSpend(discoveryApi, fetchApi)
      .then(answer => {
        if (!mounted) return;
        const outcome: Outcome =
          answer.spend === null
            ? { kind: 'error' }
            : {
                kind: 'figures',
                spend: answer.spend,
                efficiency: answer.efficiency,
              };
        setResult({ attempt, outcome });
      })
      .catch(error => {
        if (!mounted) return;
        setResult({ attempt, outcome: { kind: failureOf(error) } });
      });
    return () => {
      mounted = false;
    };
  }, [discoveryApi, fetchApi, attempt]);

  const current = result?.attempt === attempt ? result.outcome : null;
  const loading = current === null;
  const figures = current?.kind === 'figures' ? current : null;
  const spendText = figures ? formatUsd(figures.spend) : '—';
  const efficiencyText =
    figures && figures.efficiency !== null
      ? `${(figures.efficiency * 100).toFixed(1)}%`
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

        {current?.kind === 'off' && (
          <Box mt={2}>
            <Typography variant="body2" color="textSecondary">
              {t('globalCluster.off')}
            </Typography>
          </Box>
        )}

        {current?.kind === 'forbidden' && (
          <Box mt={2}>
            <Alert severity="info">{t('globalCluster.needsPermission')}</Alert>
          </Box>
        )}

        {current?.kind === 'error' && (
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
