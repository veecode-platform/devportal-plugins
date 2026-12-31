import { FC, useEffect, useMemo, useState } from 'react';
import { useLocation } from 'react-router-dom';
import Box from '@material-ui/core/Box';
import Alert from '@material-ui/lab/Alert';
import {
  Entity,
  getCompoundEntityRef,
  stringifyEntityRef,
} from '@backstage/catalog-model';
import { useEntity } from '@backstage/plugin-catalog-react';
import { usePermission } from '@backstage/plugin-permission-react';
import { useTranslationRef } from '@backstage/core-plugin-api/alpha';
import { costInsightsAwsReadPermission } from '@aws/cost-insights-plugin-for-backstage-common';
import { costInsightsTranslationRef } from '../translations';
import { lastClosedMonth, recentMonths } from '../api/CostPerAppClient';
import { CleanEntityCostCard } from './CleanEntityCostCard';
import { EntityClusterCostCard } from './EntityClusterCostCard';
import { AppEntity, CostGrid, useAppEntity } from './costShared';
import { AppCostMonth } from './appCost/AppCostMonth';
import { monthFromLink } from './appCost/months';

const LABEL_SELECTOR = 'backstage.io/kubernetes-label-selector';
const TAG_ANNOTATIONS = [
  'aws.amazon.com/cost-insights-tags',
  'aws.amazon.com/cost-insights-cost-categories',
];

// An app is the entity of the configured kind and namespace that carries its
// name, and cost rows are keyed by that name. A piece of the app, such as the
// <app>-back Component, has no row of its own.
function isAppEntity(entity: Entity, app: AppEntity): boolean {
  return (
    entity.kind.toLocaleLowerCase('en-US') === app.kind &&
    (entity.metadata.namespace ?? 'default').toLocaleLowerCase('en-US') ===
      app.namespace
  );
}

// The whole Costs tab. The month is the app's own, for its owners, on its
// entity. The AWS card needs a tag on the entity, and the in-cluster card needs
// the label selector; both read routes behind the cost read permission, so only
// its holders see them.
export const EntityAppCostContent: FC = () => {
  const { entity } = useEntity();
  const { t } = useTranslationRef(costInsightsTranslationRef);
  const appEntity = useAppEntity();
  const costRead = usePermission({ permission: costInsightsAwsReadPermission });
  const location = useLocation();
  const [today] = useState(() => new Date());
  const offered = useMemo(() => recentMonths(today, 7), [today]);
  const lastClosed = lastClosedMonth(today);
  const requested = new URLSearchParams(location.search).get('month');
  const [selection, setSelection] = useState(() =>
    monthFromLink(requested, offered, lastClosed),
  );

  useEffect(() => {
    if (requested !== null) {
      setSelection(monthFromLink(requested, offered, lastClosed));
    }
  }, [requested, offered, lastClosed]);

  const annotations = entity.metadata.annotations ?? {};
  const hasLabelSelector = Boolean(annotations[LABEL_SELECTOR]);
  const hasTags = TAG_ANNOTATIONS.some(key => Boolean(annotations[key]));

  if (!hasLabelSelector && !hasTags) {
    return <CleanEntityCostCard />;
  }

  const showMonth = hasLabelSelector && isAppEntity(entity, appEntity);
  const showAws = hasTags && !costRead.loading && costRead.allowed;
  const showCluster = hasLabelSelector && !costRead.loading && costRead.allowed;
  const showBelow = showAws || showCluster;

  // Under the month, the AWS card, then the in-cluster card of the entity.
  const belowMonth = (
    <>
      {showAws && <CleanEntityCostCard />}
      {showCluster && (
        <Box mt={showAws ? 2 : 0}>
          <CostGrid>
            <EntityClusterCostCard />
          </CostGrid>
        </Box>
      )}
    </>
  );

  return (
    <>
      {showMonth ? (
        <AppCostMonth
          key={stringifyEntityRef(entity)}
          entityRef={getCompoundEntityRef(entity)}
          app={entity.metadata.name}
          today={today}
          month={selection.month}
          notOffered={selection.notOffered}
          onMonthChange={month => setSelection({ month, notOffered: null })}
        >
          {showBelow && <Box mt={2}>{belowMonth}</Box>}
        </AppCostMonth>
      ) : (
        belowMonth
      )}
      {!showMonth && !showBelow && !costRead.loading && (
        <Alert severity="info">{t('appCost.nothingHere')}</Alert>
      )}
    </>
  );
};
