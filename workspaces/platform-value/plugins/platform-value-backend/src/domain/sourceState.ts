import { SchedulerServiceTaskScheduleDefinition } from '@backstage/backend-plugin-api';
import { durationToMilliseconds } from '@backstage/types';
import { Duration } from 'luxon';
import {
  CollectionReport,
  SourceState,
} from '@veecode-platform/backstage-plugin-platform-value-common';

type ConfiguredState = CollectionReport['state'];

const CONFIGURED_STATES_WORST_FIRST: readonly ConfiguredState[] = [
  'failing',
  'stale',
  'never-collected',
  'up-to-date',
];

const FIXED_STALE_AFTER_MS = 36 * 60 * 60 * 1000;

export function sourceState(
  status: { configured: boolean; lastSuccessAt?: string; lastError?: string },
  now: Date,
  thresholdMs: number,
): SourceState {
  if (!status.configured) {
    return 'not-configured';
  }
  if (status.lastError !== undefined) {
    return 'failing';
  }
  if (status.lastSuccessAt === undefined) {
    return 'never-collected';
  }
  return now.getTime() - Date.parse(status.lastSuccessAt) > thresholdMs
    ? 'stale'
    : 'up-to-date';
}

export function collectionState(
  states: readonly SourceState[],
): CollectionReport['state'] {
  const configured = states.filter(
    (state): state is ConfiguredState => state !== 'not-configured',
  );
  return (
    CONFIGURED_STATES_WORST_FIRST.find(state => configured.includes(state)) ??
    'never-collected'
  );
}

export function staleAfterMs(
  frequency: SchedulerServiceTaskScheduleDefinition['frequency'],
): number {
  if (Duration.isDuration(frequency)) {
    return 2 * frequency.toMillis();
  }
  if ('cron' in frequency || 'trigger' in frequency) {
    return FIXED_STALE_AFTER_MS;
  }
  return 2 * durationToMilliseconds(frequency);
}
