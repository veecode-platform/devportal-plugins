import { useState } from 'react';
import { LinearProgress, Typography } from '@material-ui/core';
import { makeStyles } from '@material-ui/core/styles';
import { Progress, ResponseErrorPanel } from '@backstage/core-components';
import { useApi } from '@backstage/core-plugin-api';
import type { MeasureSummary } from '@veecode-platform/backstage-plugin-platform-value-common';
import useAsyncRetry from 'react-use/esm/useAsyncRetry';
import { platformValueApiRef } from '../../api';
import { CollectionStatus } from './CollectionStatus';
import { HeadlineCards } from './HeadlineCards';
import { MeasureDetailDialog } from './MeasureDetailDialog';
import { MeasuresTable } from './MeasuresTable';
import { TEMPLATE_RUNS_MEASURE_ID } from './builtinMeasures';
import { TemplateRunsChart } from './TemplateRunsChart';
import type { PeriodDays } from './period';

const useStyles = makeStyles({
  heading: { margin: '24px 0 8px' },
});

export const ValueOverview = ({ days }: { days: PeriodDays }) => {
  const classes = useStyles();
  const api = useApi(platformValueApiRef);
  const summary = useAsyncRetry(() => api.getSummary(days), [api, days]);
  const runs = useAsyncRetry(
    () => api.getSeries(TEMPLATE_RUNS_MEASURE_ID, days),
    [api, days],
  );
  const [selected, setSelected] = useState<MeasureSummary | null>(null);

  if (summary.error) {
    return <ResponseErrorPanel error={summary.error} />;
  }
  if (!summary.value) {
    return <Progress />;
  }
  const overview = summary.value;
  const runsTitle = runs.value?.measure.title ?? 'Template runs';

  return (
    <>
      {(summary.loading || runs.loading) && <LinearProgress />}
      <CollectionStatus
        sources={overview.sources}
        days={days}
        onCollected={() => {
          summary.retry();
          runs.retry();
        }}
      />
      <HeadlineCards summary={overview} onOpen={setSelected} />
      <Typography variant="h6" component="h2" className={classes.heading}>
        {`${runsTitle} per day`}
      </Typography>
      {runs.error && <ResponseErrorPanel error={runs.error} />}
      {runs.value && <TemplateRunsChart series={runs.value} />}
      {!runs.error && !runs.value && <Progress />}
      <Typography variant="h6" component="h2" className={classes.heading}>
        All measures
      </Typography>
      <MeasuresTable measures={overview.measures} onOpen={setSelected} />
      <MeasureDetailDialog
        measure={selected}
        days={days}
        onClose={() => setSelected(null)}
      />
    </>
  );
};
