import { useEffect, useRef, useState } from 'react';
import { Button, Typography } from '@material-ui/core';
import { Alert } from '@material-ui/lab';
import { useApi } from '@backstage/core-plugin-api';
import { ResponseError } from '@backstage/errors';
import type {
  SourceId,
  SourceStatus,
} from '@veecode-platform/backstage-plugin-platform-value-common';
import { platformValueApiRef } from '../../api';
import { formatDateTime, formatDay } from './format';
import { SOURCE_LABELS } from './labels';

const POLL_INTERVAL_MS = 3000;
const WAIT_CAP_MS = 2 * 60 * 1000;
const CONFLICT_STATUS = 409;
const STILL_RUNNING =
  'The collection is still running. The page will show it on the next reload.';

type RunMarks = ReadonlyMap<SourceId, string | undefined>;

type Phase =
  | { kind: 'idle' }
  | { kind: 'starting' }
  | { kind: 'collecting'; runMarksBefore: RunMarks }
  | { kind: 'still-running' };

function sourceStatusText(source: SourceStatus): string {
  const collected = source.lastSuccessAt
    ? `last collected ${formatDateTime(source.lastSuccessAt)}`
    : 'not collected yet';
  const covered = source.coveredFrom
    ? `, covered from ${formatDay(source.coveredFrom)}`
    : '';
  return `${SOURCE_LABELS[source.id]}: ${collected}${covered}`;
}

function configuredRunMarks(sources: SourceStatus[]): RunMarks {
  return new Map(
    sources
      .filter(source => source.configured)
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

export const CollectionStatus = ({
  sources,
  days,
  onCollected,
}: {
  sources: SourceStatus[];
  days: number;
  onCollected: () => void;
}) => {
  const api = useApi(platformValueApiRef);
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
        const summary = await api.getSummary(days);
        if (!waiting) {
          return;
        }
        if (allRunsChanged(summary.sources, runMarksBefore)) {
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
  }, [phase, api, days]);

  const startCollection = async () => {
    const runMarksBefore = configuredRunMarks(sources);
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
    <section aria-label="Collection status">
      {sources
        .filter(source => source.configured)
        .map(source => (
          <div key={source.id}>
            <Typography variant="body2">{sourceStatusText(source)}</Typography>
            {source.lastError && (
              <Alert severity="warning">
                {`${SOURCE_LABELS[source.id]}: ${source.lastError}`}
              </Alert>
            )}
          </div>
        ))}
      <Button
        variant="outlined"
        size="small"
        disabled={phase.kind === 'starting' || collecting}
        onClick={() => startCollection()}
      >
        {collecting ? 'Collecting…' : 'Collect now'}
      </Button>
      {startError && (
        <Alert severity="error">
          {`Collection could not start: ${startError}`}
        </Alert>
      )}
      {phase.kind === 'still-running' && (
        <Alert severity="info">{STILL_RUNNING}</Alert>
      )}
    </section>
  );
};
