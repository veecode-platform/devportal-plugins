import { Typography } from '@material-ui/core';
import { Progress, ResponseErrorPanel } from '@backstage/core-components';
import { useApi } from '@backstage/core-plugin-api';
import type { TimeSavedDetail } from '@veecode-platform/backstage-plugin-platform-value-common';
import useAsync from 'react-use/esm/useAsync';
import { platformValueApiRef } from '../../api';
import { TemplateEstimatesTable } from './TemplateEstimatesTable';
import { TemplateRunsTable } from './TemplateRunsTable';
import { readingDetailText } from './format';
import type { PeriodDays } from './period';

const Breakdown = ({ detail }: { detail: TimeSavedDetail }) => (
  <>
    <Typography paragraph>
      Completed runs by people outside the excluded groups, times the estimate
      on each template. Failed runs and runs by excluded groups do not count.
    </Typography>
    <Typography paragraph>
      {`Total for the period: ${readingDetailText(detail.total, 'hours')}.`}
    </Typography>
    <Typography variant="subtitle2">Excluded groups</Typography>
    {detail.excludedGroups.length > 0 ? (
      <ul>
        {detail.excludedGroups.map(group => (
          <li key={group}>{group}</li>
        ))}
      </ul>
    ) : (
      <Typography paragraph>No groups are excluded.</Typography>
    )}
    <Typography variant="subtitle2">Templates</Typography>
    <TemplateEstimatesTable templates={detail.templates} />
    <Typography variant="subtitle2">Runs</Typography>
    <TemplateRunsTable runs={detail.runs} />
  </>
);

export const TimeSavedBreakdown = ({ days }: { days: PeriodDays }) => {
  const api = useApi(platformValueApiRef);
  const detail = useAsync(() => api.getTimeSaved(days), [api, days]);

  if (detail.error) {
    return <ResponseErrorPanel error={detail.error} />;
  }
  if (!detail.value) {
    return <Progress />;
  }
  return <Breakdown detail={detail.value} />;
};
