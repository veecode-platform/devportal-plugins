import { parseEntityRef } from '@backstage/catalog-model';

/**
 * Written inside a quoted label matcher of a measure query, for example
 * `owner!~"$excludedOwners"`. Each collection replaces it with a regular
 * expression that matches the names of the excluded users, ignoring case.
 */
export const EXCLUDED_OWNERS = '$excludedOwners';

const QUOTED = `"${EXCLUDED_OWNERS}"`;

export function usesExcludedOwners(query: string): boolean {
  return query.includes(EXCLUDED_OWNERS);
}

/** True when every use of the placeholder is a whole quoted string. */
export function quotesExcludedOwners(query: string): boolean {
  return query.split(EXCLUDED_OWNERS).length === query.split(QUOTED).length;
}

/**
 * Replaces the placeholder with the names of `excludedUsers` (lowercase entity
 * refs), matched without regard to case. The name is the part of the ref after
 * the last slash, the value the app registry writes as a namespace's owner.
 */
export function withExcludedOwners(
  query: string,
  excludedUsers: ReadonlySet<string>,
): string {
  const names = [
    ...new Set(
      [...excludedUsers].map(ref =>
        parseEntityRef(ref, { defaultKind: 'user' }).name.toLowerCase(),
      ),
    ),
  ].sort();
  if (names.length === 0) {
    throw new Error(`no excluded users to replace ${EXCLUDED_OWNERS} with`);
  }
  const pattern = `(?i)${names.map(escapeRegex).join('|')}`;
  return query.split(QUOTED).join(`"${escapeString(pattern)}"`);
}

function escapeRegex(text: string): string {
  return text.replace(/[\\^$.|?*+()[\]{}]/g, '\\$&');
}

/** Escapes a value for a double-quoted PromQL or LogQL string. */
function escapeString(text: string): string {
  return text.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
}
