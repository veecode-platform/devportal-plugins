/**
 * The sentence a failed backend answer carries. The plugin's own routes send a
 * string; the Backstage error middleware sends {name, message}. An empty
 * message says nothing, so the HTTP status text stands in for it.
 */
export function errorMessageOf(error: unknown, statusText: string): string {
  const message =
    typeof error === 'object' && error !== null && 'message' in error
      ? error.message
      : error;
  return typeof message === 'string' && message !== '' ? message : statusText;
}
