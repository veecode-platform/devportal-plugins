// Same prefix as MISSING_ENVIRONMENT_VARIABLES_PREFIX in the marketplace
// backend (validation/environmentVariables.ts).
const PREFIX = 'Missing environment variables in the portal pod: ';

/**
 * Names of the missing variables when the backend refused a configuration for
 * that reason, or undefined for any other message.
 */
export function parseMissingEnvironmentVariables(
  message?: string | null,
): string[] | undefined {
  if (!message?.startsWith(PREFIX)) return undefined;
  const list = message.slice(PREFIX.length).split('.')[0];
  const names = list
    .split(',')
    .map(name => name.trim())
    .filter(Boolean);
  return names.length > 0 ? names : undefined;
}

type WithLinks = {
  metadata?: {
    links?: Array<{ url?: string; title?: string }>;
    annotations?: Record<string, string>;
  };
};

/**
 * Source code link of the plugin, from its "Source Code" link or, failing
 * that, from the first package that has one or a source-location annotation.
 */
export function getSourceCodeUrl(
  ...entities: Array<WithLinks | undefined>
): string | undefined {
  for (const entity of entities) {
    const link = entity?.metadata?.links?.find(
      l => l.url && /source/i.test(l.title ?? ''),
    );
    if (link?.url) return link.url;
  }
  for (const entity of entities) {
    const location =
      entity?.metadata?.annotations?.['backstage.io/source-location'];
    if (location?.startsWith('url:')) return location.slice('url:'.length);
  }
  return undefined;
}
