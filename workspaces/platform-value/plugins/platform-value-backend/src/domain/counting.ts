import { RunCounting } from '@veecode-platform/backstage-plugin-platform-value-common';

/** The scaffolder task statuses after which a run no longer changes. */
export const TERMINAL_RUN_STATUSES: readonly string[] = [
  'completed',
  'failed',
  'cancelled',
];

/**
 * A run adds time saved only when it completed, someone outside the excluded
 * set (lowercase entity refs) started it, and its template carries an estimate.
 */
export function countRun(
  run: { status: string; createdBy: string },
  estimateHours: number | undefined,
  excludedUsers: ReadonlySet<string>,
): RunCounting {
  if (run.status !== 'completed') {
    return { counted: false, reason: 'not-completed' };
  }
  if (excludedUsers.has(run.createdBy.toLowerCase())) {
    return { counted: false, reason: 'excluded-user' };
  }
  if (estimateHours === undefined) {
    return { counted: false, reason: 'no-estimate' };
  }
  return { counted: true, estimateHours };
}
