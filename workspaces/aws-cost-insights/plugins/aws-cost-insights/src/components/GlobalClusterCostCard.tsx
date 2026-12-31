import { FC, ReactNode, useEffect, useState } from 'react';
import Box from '@material-ui/core/Box';
import Typography from '@material-ui/core/Typography';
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
import {
  CostCard,
  SectionError,
  TABULAR_NUMS,
  formatShare,
  formatUsd,
} from './costShared';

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

// A figure is its value, with its name under it, as in the other cards.
const Figure: FC<{ label: string; children: ReactNode }> = ({
  label,
  children,
}) => (
  <Box minWidth={0}>
    <Typography variant="h5" component="p" style={TABULAR_NUMS}>
      {children}
    </Typography>
    <Typography variant="body2" color="textSecondary">
      {label}
    </Typography>
  </Box>
);

/**
 * Yesterday's spend and efficiency of the platform cluster, read through the
 * plugin backend. It sits on the Cluster and database tab, whatever month that
 * tab shows, so it also shows when the month's table fails to load.
 */
export const GlobalClusterCostCard: FC = () => {
  const discoveryApi = useApi(discoveryApiRef);
  const fetchApi = useApi(fetchApiRef);
  const { t } = useTranslationRef(costInsightsTranslationRef);
  const locale = t('costShared.locale');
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

  // A missing figure is a dash, never a zero.
  function spendText(): ReactNode {
    if (loading) return <Skeleton width={96} />;
    return figures ? formatUsd(figures.spend, locale) : '—';
  }
  function efficiencyText(): ReactNode {
    if (loading) return <Skeleton width={72} />;
    return figures && figures.efficiency !== null
      ? formatShare(figures.efficiency, locale)
      : '—';
  }

  return (
    <CostCard span={3} size="small" title={t('globalCluster.title')}>
      <Typography variant="body2" color="textSecondary">
        {t('globalCluster.subtitle')}
      </Typography>

      <Box
        display="flex"
        alignItems="flex-end"
        flexWrap="wrap"
        mt={2}
        style={{ gap: 32 }}
      >
        <Figure label={t('globalCluster.spend')}>{spendText()}</Figure>
        <Figure label={t('globalCluster.efficiency')}>
          {efficiencyText()}
        </Figure>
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
    </CostCard>
  );
};
