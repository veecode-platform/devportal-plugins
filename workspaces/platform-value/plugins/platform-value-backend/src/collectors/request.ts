/** The longest a request to a source may take before it fails. */
export const REQUEST_TIMEOUT_MS = 30_000;

/** Aborts when the collection is aborted or when the request has waited too long. */
export function requestSignal(collection: AbortSignal): AbortSignal {
  return AbortSignal.any([collection, AbortSignal.timeout(REQUEST_TIMEOUT_MS)]);
}

/**
 * Settles like `work`, but rejects with the reason of the request signal once
 * that signal aborts. For calls that take no signal, such as the catalog client.
 */
export function raceRequest<T>(
  work: Promise<T>,
  collection: AbortSignal,
): Promise<T> {
  const signal = requestSignal(collection);
  const stopped = new Promise<never>((_resolve, reject) => {
    if (signal.aborted) {
      reject(signal.reason);
      return;
    }
    signal.addEventListener('abort', () => reject(signal.reason), {
      once: true,
    });
  });
  return Promise.race([work, stopped]);
}
