import { Duration } from 'luxon';

export const FILLED_LATER_MARKER =
  '(preenchida depois, pela estimativa atual do template)';

/** Hours in an ISO 8601 duration such as `PT45H`; undefined when it is not a positive duration. */
export function parseEstimateHours(
  value: string | undefined,
): number | undefined {
  if (!value) {
    return undefined;
  }
  const duration = Duration.fromISO(value);
  if (!duration.isValid) {
    return undefined;
  }
  const hours = duration.as('hours');
  return hours > 0 ? hours : undefined;
}

/**
 * The source of an estimate that a run took from its current template after it
 * had started. The marker tells a reader that the figure was not known at start.
 */
export function markFilledLater(source?: string): string {
  return source ? `${source} ${FILLED_LATER_MARKER}` : FILLED_LATER_MARKER;
}
