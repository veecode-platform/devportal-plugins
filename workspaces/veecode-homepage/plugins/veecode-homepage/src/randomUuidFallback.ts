/**
 * Secure-context fallback: `crypto.randomUUID()` only exists on HTTPS/localhost
 * origins. On a plain-HTTP deployment it is undefined and the upstream visits
 * storage (`@backstage/plugin-home` VisitsStorageApi.save) throws, so
 * "Recently/Top visited" never records. Add a small RFC-4122 v4 fallback
 * (crypto.getRandomValues IS available on HTTP) at plugin init so the plugin
 * works on any origin.
 *
 * A function that each entry calls, because the package declares
 * `sideEffects: false` and the bundler drops an import that nothing uses.
 */
export function ensureRandomUuid() {
  if (
    typeof window === 'undefined' ||
    !window.crypto ||
    typeof window.crypto.randomUUID === 'function'
  ) {
    return;
  }
  window.crypto.randomUUID = () => {
    const bytes = new Uint8Array(16);
    window.crypto.getRandomValues(bytes);
    bytes[6] = (bytes[6] & 0x0f) | 0x40; // version 4
    bytes[8] = (bytes[8] & 0x3f) | 0x80; // variant 10
    const hex = [...bytes].map(b => b.toString(16).padStart(2, '0'));
    return `${hex.slice(0, 4).join('')}-${hex.slice(4, 6).join('')}-${hex
      .slice(6, 8)
      .join('')}-${hex.slice(8, 10).join('')}-${hex.slice(10, 16).join('')}`;
  };
}
