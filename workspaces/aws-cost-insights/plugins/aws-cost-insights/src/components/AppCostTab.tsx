import { FC, useEffect, useMemo, useState } from 'react';
import { useLocation } from 'react-router-dom';
import Accordion from '@material-ui/core/Accordion';
import AccordionDetails from '@material-ui/core/AccordionDetails';
import AccordionSummary from '@material-ui/core/AccordionSummary';
import Box from '@material-ui/core/Box';
import Typography from '@material-ui/core/Typography';
import ExpandMoreIcon from '@material-ui/icons/ExpandMore';
import { Entity, getCompoundEntityRef } from '@backstage/catalog-model';
import { useEntity } from '@backstage/plugin-catalog-react';
import { usePermission } from '@backstage/plugin-permission-react';
import { useTranslationRef } from '@backstage/core-plugin-api/alpha';
import { costInsightsAwsReadPermission } from '@aws/cost-insights-plugin-for-backstage-common';
import { costInsightsTranslationRef } from '../translations';
import { lastClosedMonth, recentMonths } from '../api/CostPerAppClient';
import { CleanEntityCostCard } from './CleanEntityCostCard';
import { EntityClusterCostCard } from './EntityClusterCostCard';
import { AppCostMonthCard } from './appCost/AppCostMonthCard';
import { monthFromLink } from './appCost/months';

const LABEL_SELECTOR = 'backstage.io/kubernetes-label-selector';
const TAG_ANNOTATIONS = [
  'aws.amazon.com/cost-insights-tags',
  'aws.amazon.com/cost-insights-cost-categories',
];

// A business app is the System in the default namespace that carries its
// name, and cost rows are keyed by that name. A piece of the app, such as the
// <app>-back Component, has no row of its own.
function isAppSystem(entity: Entity): boolean {
  return (
    entity.kind.toLocaleLowerCase('en-US') === 'system' &&
    (entity.metadata.namespace ?? 'default').toLocaleLowerCase('en-US') ===
      'default'
  );
}

// The whole Costs tab. The month card runs on the platform cluster, so it and
// the in-cluster card need the label selector; the AWS card needs a tag.
// The month card is for the app's owners, on the app's System; the technical
// cards read routes behind the cost read permission, so only its holders see
// them.
export const EntityAppCostContent: FC = () => {
  const { entity } = useEntity();
  const { t } = useTranslationRef(costInsightsTranslationRef);
  const costRead = usePermission({ permission: costInsightsAwsReadPermission });
  const showTechnical = !costRead.loading && costRead.allowed;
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

  return (
    <>
      {hasLabelSelector && isAppSystem(entity) && (
        <AppCostMonthCard
          entityRef={getCompoundEntityRef(entity)}
          app={entity.metadata.name}
          today={today}
          month={selection.month}
          notOffered={selection.notOffered}
          onMonthChange={month => setSelection({ month, notOffered: null })}
        />
      )}
      {showTechnical && (
        <Accordion TransitionProps={{ unmountOnExit: true }}>
          <AccordionSummary
            expandIcon={<ExpandMoreIcon />}
            aria-controls="app-cost-technical-content"
            id="app-cost-technical-header"
          >
            <Box>
              <Typography variant="subtitle1" style={{ fontWeight: 600 }}>
                {t('appCost.technicalTitle')}
              </Typography>
              <Typography variant="body2" color="textSecondary">
                {t('appCost.technicalHint')}
              </Typography>
            </Box>
          </AccordionSummary>
          <AccordionDetails id="app-cost-technical-content">
            <Box width="100%">
              {hasTags && <CleanEntityCostCard />}
              {hasLabelSelector && <EntityClusterCostCard />}
            </Box>
          </AccordionDetails>
        </Accordion>
      )}
    </>
  );
};
