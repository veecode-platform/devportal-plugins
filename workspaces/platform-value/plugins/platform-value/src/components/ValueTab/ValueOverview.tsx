import { useEffect, useState } from 'react';
import Button from '@material-ui/core/Button';
import LinearProgress from '@material-ui/core/LinearProgress';
import Typography from '@material-ui/core/Typography';
import { makeStyles } from '@material-ui/core/styles';
import { Alert } from '@material-ui/lab';
import { Progress, ResponseErrorPanel } from '@backstage/core-components';
import { useApi } from '@backstage/core-plugin-api';
import type {
  MeasureCategory,
  ValueOverview as Overview,
} from '@veecode-platform/backstage-plugin-platform-value-common';
import useAsyncRetry from 'react-use/esm/useAsyncRetry';
import { platformValueApiRef } from '../../api';
import { useValueTranslation } from '../../translations';
import { CollectionStatus } from './CollectionStatus';
import { DetailByPillar } from './DetailByPillar';
import { HowCalculated } from './HowCalculated';
import { PillarCards } from './PillarCards';
import { SourcesTable } from './SourcesTable';
import { TrendCard } from './TrendCard';
import { useValueFormat } from './format';
import type { PeriodDays } from './period';

const useStyles = makeStyles(theme => ({
  overview: {
    display: 'flex',
    flexDirection: 'column',
    gap: theme.spacing(3),
  },
  periodRow: {
    display: 'flex',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: theme.spacing(2),
  },
  period: {
    color: theme.palette.text.secondary,
  },
  trendAndHow: {
    display: 'grid',
    gridTemplateColumns: 'minmax(0, 2fr) minmax(0, 1fr)',
    alignItems: 'stretch',
    gap: theme.spacing(3),
    '@media (max-width: 960px)': {
      gridTemplateColumns: 'minmax(0, 1fr)',
    },
  },
}));

type OverviewForDays = { days: PeriodDays; overview: Overview };

export const ValueOverview = ({ days }: { days: PeriodDays }) => {
  const classes = useStyles();
  const api = useApi(platformValueApiRef);
  const t = useValueTranslation();
  const fmt = useValueFormat();
  const read = useAsyncRetry(
    async (): Promise<OverviewForDays> => ({
      days,
      overview: await api.getOverview(days),
    }),
    [api, days],
  );
  const [lastLoaded, setLastLoaded] = useState<OverviewForDays>();
  const [selected, setSelected] = useState<MeasureCategory>('time-saved');

  useEffect(() => {
    if (read.value) {
      setLastLoaded(read.value);
    }
  }, [read.value]);

  // useAsyncRetry drops its value when a read fails, so keep the last overview
  // that loaded to show under the error.
  const shown = read.value ?? lastLoaded;
  if (!shown) {
    return read.error && !read.loading ? (
      <ResponseErrorPanel error={read.error} />
    ) : (
      <Progress />
    );
  }
  const { days: shownDays, overview } = shown;

  return (
    <div className={classes.overview}>
      {read.loading && <LinearProgress />}
      {read.error && !read.loading && (
        <Alert
          severity="error"
          action={
            <Button color="inherit" size="small" onClick={() => read.retry()}>
              {t('page.retry')}
            </Button>
          }
        >
          {t('page.refreshFailed', { message: read.error.message })}
        </Alert>
      )}
      <div className={classes.periodRow}>
        <Typography variant="body2" className={classes.period}>
          {t('page.periodLine', {
            days: String(shownDays),
            from: fmt.day(overview.period.from),
            to: fmt.day(overview.period.to),
          })}
        </Typography>
        <CollectionStatus
          collection={overview.collection}
          onCollected={() => read.retry()}
        />
      </div>
      <PillarCards
        pillars={overview.pillars}
        selected={selected}
        onSelect={setSelected}
      />
      <div className={classes.trendAndHow}>
        <TrendCard
          overview={overview}
          selected={selected}
          onSelect={setSelected}
        />
        <HowCalculated overview={overview} selected={selected} />
      </div>
      <DetailByPillar overview={overview} />
      <SourcesTable overview={overview} />
    </div>
  );
};
