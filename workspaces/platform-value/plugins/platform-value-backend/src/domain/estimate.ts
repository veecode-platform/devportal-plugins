import { Duration } from 'luxon';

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
