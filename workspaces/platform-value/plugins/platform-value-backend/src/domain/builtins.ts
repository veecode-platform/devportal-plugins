import {
  BuiltinMeasureDefinition,
  BuiltinMeasureId,
  MeasureReading,
} from '@veecode-platform/backstage-plugin-platform-value-common';
import { CollectedRun, UNKNOWN_CREATOR } from '../collectors/types';
import { median } from './aggregate';

export function isExcluded(run: CollectedRun): boolean {
  return !run.counting.counted && run.counting.reason === 'excluded-user';
}

export function isEligible(run: CollectedRun): boolean {
  return run.status === 'completed' && !isExcluded(run);
}

export interface BuiltinMeasure {
  definition: BuiltinMeasureDefinition;
  read(runs: readonly CollectedRun[]): MeasureReading;
}

function countedHours(run: CollectedRun): number {
  return run.counting.counted ? run.counting.estimateHours : 0;
}

export const BUILTINS: Record<BuiltinMeasureId, BuiltinMeasure> = {
  'time-saved': {
    definition: {
      origin: 'builtin',
      id: 'time-saved',
      source: 'scaffolder',
      category: 'time-saved',
      kind: 'estimated',
      unit: 'hours',
      aggregation: 'sum',
    },
    read(runs) {
      const eligible = runs.filter(isEligible);
      if (eligible.length > 0 && !eligible.some(run => run.counting.counted)) {
        return { status: 'no-data', reason: 'no-estimate' };
      }
      return {
        status: 'ok',
        value: runs.reduce((total, run) => total + countedHours(run), 0),
      };
    },
  },
  'template-runs': {
    definition: {
      origin: 'builtin',
      id: 'template-runs',
      source: 'scaffolder',
      category: 'queue-avoided',
      kind: 'measured',
      unit: 'count',
      aggregation: 'sum',
    },
    read(runs) {
      return { status: 'ok', value: runs.filter(isEligible).length };
    },
  },
  'run-duration': {
    definition: {
      origin: 'builtin',
      id: 'run-duration',
      source: 'scaffolder',
      category: 'queue-avoided',
      kind: 'measured',
      unit: 'minutes',
      aggregation: 'median',
    },
    read(runs) {
      const value = median(
        runs.filter(isEligible).flatMap(run => run.durationMinutes ?? []),
      );
      return value === undefined
        ? { status: 'no-data', reason: 'no-runs' }
        : { status: 'ok', value };
    },
  },
  'runs-without-estimate': {
    definition: {
      origin: 'builtin',
      id: 'runs-without-estimate',
      source: 'scaffolder',
      category: 'time-saved',
      kind: 'measured',
      unit: 'count',
      aggregation: 'sum',
    },
    read(runs) {
      const eligible = runs.filter(isEligible);
      const withoutEstimate = eligible.filter(
        run => !run.counting.counted && run.counting.reason === 'no-estimate',
      );
      return {
        status: 'ok',
        value: withoutEstimate.length,
        outOf: eligible.length,
      };
    },
  },
  'template-users': {
    definition: {
      origin: 'builtin',
      id: 'template-users',
      source: 'scaffolder',
      category: 'queue-avoided',
      kind: 'measured',
      unit: 'people',
      aggregation: 'distinct',
    },
    read(runs) {
      const people = new Set(
        runs
          .filter(run => isEligible(run) && run.createdBy !== UNKNOWN_CREATOR)
          .map(run => run.createdBy.toLowerCase()),
      );
      return { status: 'ok', value: people.size };
    },
  },
};
