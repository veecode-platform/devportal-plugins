import { useEffect, useRef, useState } from 'react';
import Button from '@material-ui/core/Button';
import Typography from '@material-ui/core/Typography';
import { makeStyles } from '@material-ui/core/styles';
import { Alert } from '@material-ui/lab';
import { useApi } from '@backstage/core-plugin-api';
import { ResponseError } from '@backstage/errors';
import type {
  CollectionReport,
  SourceId,
  SourceStatus,
} from '@veecode-platform/backstage-plugin-platform-value-common';
import { platformValueApiRef } from '../../api';
import { useValueTranslation, type ValueTranslate } from '../../translations';
import { useValueFormat } from './format';
import { SourceStateChip } from './SourceStateChip';

const POLL_INTERVAL_MS = 3000;
const WAIT_CAP_MS = 2 * 60 * 1000;
const CONFLICT_STATUS = 409;

const COLLECTION_STATE_KEYS = {
  'up-to-date': 'collection.upToDate',
  stale: 'collection.stale',
  failing: 'collection.failing',
  'never-collected': 'collection.neverCollected',
} as const satisfies Record<CollectionReport['state'], string>;

type RunMarks = ReadonlyMap<SourceId, string | undefined>;

type Phase =
  | { kind: 'idle' }
  | { kind: 'starting' }
  | { kind: 'collecting'; runMarksBefore: RunMarks }
  | { kind: 'still-running' };

const useStyles = makeStyles(theme => ({
  root: {
    display: 'flex',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: theme.spacing(1.5),
  },
  alertLine: {
    flexBasis: '100%',
  },
}));

function configuredRunMarks(sources: SourceStatus[]): RunMarks {
  return new Map(
    sources
      .filter(source => source.state !== 'not-configured')
      .map((source): [SourceId, string | undefined] => [
        source.id,
        source.lastRunAt,
      ]),
  );
}

function allRunsChanged(sources: SourceStatus[], runMarks: RunMarks): boolean {
  return Array.from(runMarks).every(
    ([id, lastRunAtBefore]) =>
      sources.find(source => source.id === id)?.lastRunAt !== lastRunAtBefore,
  );
}

function isConflict(error: unknown): boolean {
  return ResponseError.is(error) && error.statusCode === CONFLICT_STATUS;
}

function errorText(error: unknown): string {
  if (ResponseError.is(error)) {
    return error.cause.message;
  }
  return error instanceof Error ? error.message : String(error);
}

function statusLine(
  collection: CollectionReport,
  t: ValueTranslate,
  time: (isoTime: string) => string,
): string {
  const counts = {
    configured: String(collection.configuredSources),
    total: String(collection.totalSources),
  };
  return collection.lastSuccessAt
    ? t('collection.line', { ...counts, time: time(collection.lastSuccessAt) })
    : t('collection.lineWithoutSuccess', counts);
}

export const CollectionStatus = ({
  collection,
  onCollected,
}: {
  collection: CollectionReport;
  onCollected: () => void;
}) => {
  const api = useApi(platformValueApiRef);
  const t = useValueTranslation();
  const fmt = useValueFormat();
  const classes = useStyles();
  const [phase, setPhase] = useState<Phase>({ kind: 'idle' });
  const [startError, setStartError] = useState<string>();
  const onCollectedRef = useRef(onCollected);

  useEffect(() => {
    onCollectedRef.current = onCollected;
  }, [onCollected]);

  useEffect(() => {
    if (phase.kind !== 'collecting') {
      return undefined;
    }
    const { runMarksBefore } = phase;
    let waiting = true;
    let pollTimer: ReturnType<typeof setTimeout> | undefined;
    const capTimer = setTimeout(() => {
      waiting = false;
      setPhase({ kind: 'still-running' });
    }, WAIT_CAP_MS);
    const poll = async () => {
      try {
        const report = await api.getCollection();
        if (!waiting) {
          return;
        }
        if (allRunsChanged(report.sources, runMarksBefore)) {
          waiting = false;
          setPhase({ kind: 'idle' });
          onCollectedRef.current();
          return;
        }
      } catch {
        // A failed read keeps the wait going; the cap ends it.
      }
      if (waiting) {
        pollTimer = setTimeout(poll, POLL_INTERVAL_MS);
      }
    };
    pollTimer = setTimeout(poll, POLL_INTERVAL_MS);
    return () => {
      waiting = false;
      clearTimeout(capTimer);
      clearTimeout(pollTimer);
    };
  }, [phase, api]);

  const startCollection = async () => {
    const runMarksBefore = configuredRunMarks(collection.sources);
    setStartError(undefined);
    setPhase({ kind: 'starting' });
    try {
      await api.collectNow();
    } catch (error) {
      if (!isConflict(error)) {
        setStartError(errorText(error));
        setPhase({ kind: 'idle' });
        return;
      }
    }
    setPhase({ kind: 'collecting', runMarksBefore });
  };

  const collecting = phase.kind === 'collecting';

  return (
    <section aria-label={t('collection.label')} className={classes.root}>
      <SourceStateChip
        state={collection.state}
        label={t(COLLECTION_STATE_KEYS[collection.state])}
      />
      <Typography variant="body2">
        {statusLine(collection, t, fmt.dateTime)}
      </Typography>
      <Button
        variant="outlined"
        size="small"
        disabled={phase.kind === 'starting' || collecting}
        onClick={() => startCollection()}
      >
        {collecting ? t('collection.collecting') : t('collection.collect')}
      </Button>
      {startError && (
        <Alert severity="error" className={classes.alertLine}>
          {t('collection.startFailed', { message: startError })}
        </Alert>
      )}
      {phase.kind === 'still-running' && (
        <Alert severity="info" className={classes.alertLine}>
          {t('collection.stillRunning')}
        </Alert>
      )}
    </section>
  );
};
