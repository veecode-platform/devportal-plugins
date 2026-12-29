// A month from the link is used only when this page offers it. Anything else
// falls back to the default and reports the requested text, so it can be shown.
export function monthFromLink(
  requested: string | null,
  offered: string[],
  fallback: string,
): { month: string; notOffered: string | null } {
  if (!requested) return { month: fallback, notOffered: null };
  if (offered.includes(requested))
    return { month: requested, notOffered: null };
  return { month: fallback, notOffered: requested };
}
