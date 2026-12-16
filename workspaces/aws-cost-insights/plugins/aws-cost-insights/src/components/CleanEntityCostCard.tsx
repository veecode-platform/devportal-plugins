/* eslint-disable no-nested-ternary -- já falhavam neste arquivo antes do bump para o 1.54.9 */
import { useState, useEffect, useMemo, FC } from 'react';
import Card from '@material-ui/core/Card';
import CardContent from '@material-ui/core/CardContent';
import Typography from '@material-ui/core/Typography';
import Box from '@material-ui/core/Box';
import Tabs from '@material-ui/core/Tabs';
import Tab from '@material-ui/core/Tab';
import CircularProgress from '@material-ui/core/CircularProgress';
import Divider from '@material-ui/core/Divider';
import CloudQueueIcon from '@material-ui/icons/CloudQueue';
import Alert from '@material-ui/lab/Alert';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
} from 'recharts';
import { useApi } from '@backstage/core-plugin-api';
import { useTranslationRef } from '@backstage/core-plugin-api/alpha';
import { costInsightsApiRef } from '@backstage-community/plugin-cost-insights';
import { Cost } from '@backstage-community/plugin-cost-insights-common';
import { useEntity } from '@backstage/plugin-catalog-react';
import { stringifyEntityRef } from '@backstage/catalog-model';
import { costInsightsTranslationRef } from '../translations';
import { RichPeriodSelect } from './RichPeriodSelect';
import {
  CostValue,
  ServiceBreakdownTooltip,
  ServiceLegend,
  serviceColorOf,
  serviceTotals,
  useCostColors,
  useServiceColors,
} from './costShared';

export type AwsStatus = 'loading' | 'success' | 'error';

export const CleanEntityCostCard: FC = () => {
  const client = useApi(costInsightsApiRef);
  const { entity } = useEntity();
  const { t } = useTranslationRef(costInsightsTranslationRef);
  const colors = useCostColors();
  const seriesColors = useServiceColors();

  const [awsStatus, setAwsStatus] = useState<AwsStatus>('loading');
  const [error, setError] = useState<string | null>(null);
  const [costData, setCostData] = useState<Cost | null>(null);

  const [intervals, setIntervals] = useState(() => {
    const today = new Date().toISOString().split('T')[0];
    return `R30/P1D/${today}`;
  });
  const [periodLabel, setPeriodLabel] = useState(t('periodSelect.past30Days'));
  const [tabIndex, setTabIndex] = useState(0);

  const entityRef = stringifyEntityRef(entity);
  const tagAnnotation =
    entity.metadata.annotations?.['aws.amazon.com/cost-insights-tags'] ||
    entity.metadata.annotations?.[
      'aws.amazon.com/cost-insights-cost-categories'
    ];

  useEffect(() => {
    let mounted = true;
    async function loadData() {
      // Without the annotation the backend answers 500 ("Annotation not found
      // on entity") — don't query, the render below shows the setup hint instead.
      if (!tagAnnotation) return;
      if (!client.getCatalogEntityDailyCost) return;
      setAwsStatus('loading');
      setError(null);
      setCostData(null); // Clear previous data so stale figures never survive across group/interval change
      try {
        const data = await client.getCatalogEntityDailyCost(
          entityRef,
          intervals,
        );
        if (mounted) {
          setCostData(data);
          setAwsStatus('success');
        }
      } catch (err: any) {
        if (mounted) {
          setCostData(null);
          setAwsStatus('error');
          setError(err?.message || t('entityCard.fetchErrorFallback'));
        }
      }
    }
    loadData();
    return () => {
      mounted = false;
    };
  }, [client, entityRef, intervals, t, tagAnnotation]);

  const serviceList = useMemo(() => {
    if (!costData?.groupedCosts?.service) return [];
    if (Array.isArray(costData.groupedCosts.service)) {
      return (costData.groupedCosts.service as any[]).map(s => s.id);
    }
    return [];
  }, [costData]);

  const chartData = useMemo(() => {
    if (!costData?.groupedCosts?.service) return [];

    const dateMap = new Map<string, any>();
    const services = Array.isArray(costData.groupedCosts.service)
      ? (costData.groupedCosts.service as any[])
      : [];

    services.forEach(srv => {
      const srvName = srv.id;
      const agg = srv.aggregation || [];
      agg.forEach((point: any) => {
        const date = point.date;
        if (!dateMap.has(date)) {
          dateMap.set(date, { date, total: 0 });
        }
        const record = dateMap.get(date);
        const amt = Number((point.amount || 0).toFixed(2));
        record[srvName] = amt;
        record.total = Number((record.total + amt).toFixed(2));
      });
    });

    // A service with no charge on a day counts as zero that day, so the
    // stacked areas stay continuous.
    const rows = Array.from(dateMap.values());
    rows.forEach(row => {
      services.forEach(srv => {
        if (row[srv.id] === undefined) row[srv.id] = 0;
      });
    });
    return rows.sort((a, b) => a.date.localeCompare(b.date));
  }, [costData]);

  const hasData = chartData.length > 0;

  const totalPeriodCost = useMemo(() => {
    return chartData.reduce((acc, curr) => acc + (curr.total || 0), 0);
  }, [chartData]);

  const dailyAverageCost = useMemo(() => {
    if (chartData.length === 0) return 0;
    return totalPeriodCost / chartData.length;
  }, [totalPeriodCost, chartData.length]);

  const periodTotals = useMemo(
    () => serviceTotals(chartData, serviceList),
    [chartData, serviceList],
  );
  const showTotal = tabIndex === 0 || serviceList.length <= 1;
  const serviceColorFor = serviceColorOf(serviceList, seriesColors);
  const colorOf = (name: string) =>
    showTotal ? colors.group.running : serviceColorFor(name);

  if (!tagAnnotation) {
    return (
      <Card variant="outlined" style={{ marginBottom: 24 }}>
        <CardContent>
          <Box display="flex" alignItems="center" mb={2}>
            <CloudQueueIcon
              color="primary"
              style={{ marginRight: 12, fontSize: 32 }}
            />
            <Typography variant="h6" color="textPrimary">
              {t('entityCard.cloudTitle')}
            </Typography>
          </Box>
          <Alert severity="info" data-testid="no-annotation-info">
            {t('entityCard.noAnnotationInfo')}
          </Alert>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card variant="outlined" style={{ marginBottom: 24 }}>
      <CardContent>
        {/* Header */}
        <Box
          display="flex"
          justifyContent="space-between"
          alignItems="center"
          flexWrap="wrap"
          mb={2}
          style={{ gap: 16 }}
        >
          <Box display="flex" alignItems="center">
            <CloudQueueIcon
              color="primary"
              style={{ marginRight: 12, fontSize: 32 }}
            />
            <div>
              <Typography variant="h6" color="textPrimary">
                {t('entityCard.cloudTitleWithPeriod' as any, {
                  period: periodLabel,
                })}
              </Typography>
              <Typography variant="body2" color="textSecondary">
                {serviceList.length === 1
                  ? t('entityCard.cloudSubtitleSingle' as any, {
                      service: serviceList[0],
                    })
                  : t('entityCard.cloudSubtitleMultiple' as any, {
                      tags: tagAnnotation || t('entityCard.defaultTagFallback'),
                    })}
              </Typography>
            </div>
          </Box>

          <RichPeriodSelect
            initialPreset="P30D"
            onPeriodChange={(newIntervals, newLabel) => {
              setIntervals(newIntervals);
              setPeriodLabel(newLabel);
            }}
          />
        </Box>

        {/* Totals for this card's own period, never a stand-in zero */}
        <Box
          display="flex"
          alignItems="baseline"
          mb={2}
          p={1.5}
          bgcolor="action.hover"
          borderRadius={6}
          style={{ gap: 20 }}
        >
          <div>
            <Typography
              variant="caption"
              color="textSecondary"
              style={{ textTransform: 'uppercase' }}
            >
              {t('entityCard.totalInPeriod' as any, { period: periodLabel })}
            </Typography>
            <Typography
              variant="h5"
              color="primary"
              style={{ fontWeight: 700 }}
            >
              <CostValue value={hasData ? totalPeriodCost : null} bold />
            </Typography>
          </div>
          <Divider orientation="vertical" flexItem />
          <div>
            <Typography variant="subtitle1" style={{ fontWeight: 600 }}>
              {hasData
                ? t('entityCard.dailyAvgFormat' as any, {
                    avg: dailyAverageCost.toFixed(2),
                  })
                : '—'}
            </Typography>
          </div>
        </Box>

        {serviceList.length > 1 && (
          <Box mb={2}>
            <Tabs
              value={tabIndex}
              indicatorColor="primary"
              textColor="primary"
              onChange={(_, val) => setTabIndex(val)}
            >
              <Tab label={t('entityCard.totalCostTab')} />
              <Tab label={t('entityCard.breakdownTab')} />
            </Tabs>
          </Box>
        )}

        <Divider style={{ marginBottom: 20 }} />

        {error && (
          <Box mb={2}>
            <Alert severity="error">
              {t('entityCard.fetchError' as any, { error })}
            </Alert>
          </Box>
        )}

        {awsStatus === 'loading' ? (
          <Box
            display="flex"
            justifyContent="center"
            alignItems="center"
            height={300}
          >
            <CircularProgress />
          </Box>
        ) : chartData.length === 0 ? (
          <Box
            display="flex"
            justifyContent="center"
            alignItems="center"
            height={200}
          >
            <Typography color="textSecondary">
              {t('entityCard.noData')}
            </Typography>
          </Box>
        ) : (
          <>
            <Box height={350} width="100%">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart
                  data={chartData}
                  margin={{ top: 10, right: 30, left: 0, bottom: 0 }}
                >
                  <CartesianGrid strokeDasharray="3 3" vertical={false} />
                  <XAxis dataKey="date" tick={{ fontSize: 12 }} />
                  <YAxis
                    tick={{ fontSize: 12 }}
                    tickFormatter={val => `$${Number(val).toFixed(2)}`}
                  />
                  <Tooltip
                    allowEscapeViewBox={{ x: false, y: false }}
                    wrapperStyle={{ zIndex: 10, pointerEvents: 'none' }}
                    content={<ServiceBreakdownTooltip colorOf={colorOf} />}
                  />
                  {showTotal ? (
                    <Area
                      type="monotone"
                      dataKey="total"
                      name={t('entityCard.totalSeries')}
                      stroke={colors.group.running}
                      fill={colors.group.running}
                      fillOpacity={0.2}
                    />
                  ) : (
                    serviceList.map((srv, idx) => (
                      <Area
                        key={srv}
                        type="monotone"
                        dataKey={srv}
                        name={srv}
                        stackId="1"
                        stroke={seriesColors[idx % seriesColors.length]}
                        fill={seriesColors[idx % seriesColors.length]}
                        fillOpacity={0.5}
                      />
                    ))
                  )}
                </AreaChart>
              </ResponsiveContainer>
            </Box>
            {!showTotal && (
              <ServiceLegend services={periodTotals} colorOf={colorOf} />
            )}
          </>
        )}
      </CardContent>
    </Card>
  );
};
