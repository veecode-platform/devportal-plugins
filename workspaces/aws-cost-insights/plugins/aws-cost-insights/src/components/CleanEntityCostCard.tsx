import { FC, useCallback, useState } from 'react';
import Box from '@material-ui/core/Box';
import Typography from '@material-ui/core/Typography';
import Alert from '@material-ui/lab/Alert';
import { useApi } from '@backstage/core-plugin-api';
import { useTranslationRef } from '@backstage/core-plugin-api/alpha';
import { costInsightsApiRef } from '@backstage-community/plugin-cost-insights';
import { useEntity } from '@backstage/plugin-catalog-react';
import { stringifyEntityRef } from '@backstage/catalog-model';
import { costInsightsTranslationRef } from '../translations';
import { DailyChart } from './awsBill/DailyChart';
import { DailyNote } from './awsBill/DailyNote';
import { ServicesList } from './awsBill/ServicesList';
import { billDaysOf, billServices, dailyCosts } from './awsBill/billModel';
import {
  CardSkeleton,
  CostCard,
  CostGrid,
  CostToolbar,
  CostValue,
  PeriodChoice,
  PeriodSelect,
  intervalsOf,
  sumAmounts,
  useLoad,
  usePeriodLabel,
} from './costShared';

/** What the AWS bill charges for the resources that carry the entity's tags. */
const TaggedCost: FC<{ entityRef: string; tags: string }> = ({
  entityRef,
  tags,
}) => {
  const client = useApi(costInsightsApiRef);
  const { t } = useTranslationRef(costInsightsTranslationRef);
  const [today] = useState(() => new Date());
  const [period, setPeriod] = useState<PeriodChoice>({
    kind: 'days',
    days: 30,
  });
  const periodLabel = usePeriodLabel()(period);
  const intervals = intervalsOf(period, today);
  const unnamed = t('adminCost.bill.total');
  const { state } = useLoad(
    useCallback(async () => {
      // Optional in the upstream contract, and always there in this plugin's client.
      const cost = await client.getCatalogEntityDailyCost?.(
        entityRef,
        intervals,
      );
      return cost ? billDaysOf(cost, unnamed) : [];
    }, [client, entityRef, intervals, unnamed]),
  );
  const days = state.status === 'ok' ? state.value : [];
  const services = billServices(days);

  return (
    <>
      <CostToolbar>
        <div>
          <Typography variant="subtitle1" component="h2">
            {t('entityCard.cloudTitle')}
          </Typography>
          <Typography variant="body2" color="textSecondary">
            {t('entityCard.cloudSubtitle' as any, { tags })}
          </Typography>
        </div>
        <PeriodSelect
          id="entity-cost-period"
          value={period}
          today={today}
          onChange={setPeriod}
        />
      </CostToolbar>
      {state.status === 'error' && (
        <Alert severity="error">
          {state.error.status === 403
            ? t('costShared.forbidden')
            : t('entityCard.fetchError' as any, {
                error:
                  state.error.message || t('entityCard.fetchErrorFallback'),
              })}
        </Alert>
      )}
      {state.status === 'ok' && services.length === 0 && (
        <Alert severity="info">{t('entityCard.noData')}</Alert>
      )}
      {(state.status === 'loading' || services.length > 0) && (
        <CostGrid>
          <CostCard span={2} size="large" title={t('adminCost.daily.title')}>
            {state.status === 'loading' ? (
              <CardSkeleton />
            ) : (
              <>
                <Box
                  display="flex"
                  alignItems="baseline"
                  flexWrap="wrap"
                  style={{ gap: '0 8px' }}
                >
                  <Typography variant="h4" component="p">
                    <CostValue value={sumAmounts(services)} />
                  </Typography>
                  <Typography variant="body2" color="textSecondary">
                    {t('entityCard.totalInPeriod' as any, {
                      period: periodLabel,
                    })}
                  </Typography>
                </Box>
                <DailyChart days={dailyCosts(days)} today={today} />
                <DailyNote days={days} today={today} />
              </>
            )}
          </CostCard>
          <CostCard size="large" title={t('adminCost.bill.services')}>
            {state.status === 'loading' ? (
              <CardSkeleton />
            ) : (
              <ServicesList days={days} rows={8} />
            )}
          </CostCard>
        </CostGrid>
      )}
    </>
  );
};

export const CleanEntityCostCard: FC = () => {
  const { entity } = useEntity();
  const { t } = useTranslationRef(costInsightsTranslationRef);
  const tags =
    entity.metadata.annotations?.['aws.amazon.com/cost-insights-tags'] ||
    entity.metadata.annotations?.[
      'aws.amazon.com/cost-insights-cost-categories'
    ];
  // Without the annotation the backend answers 500, so nothing is asked.
  if (!tags) {
    return (
      <Alert severity="info" data-testid="no-annotation-info">
        {t('entityCard.noAnnotationInfo')}
      </Alert>
    );
  }
  const entityRef = stringifyEntityRef(entity);
  return <TaggedCost key={entityRef} entityRef={entityRef} tags={tags} />;
};
