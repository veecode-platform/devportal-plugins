/** The longest a request to a source may take before it fails. */
export const REQUEST_TIMEOUT_MS = 30_000;

/** Aborts when the collection is aborted or when the request has waited too long. */
export function requestSignal(collection: AbortSignal): AbortSignal {
  return AbortSignal.any([collection, AbortSignal.timeout(REQUEST_TIMEOUT_MS)]);
}
