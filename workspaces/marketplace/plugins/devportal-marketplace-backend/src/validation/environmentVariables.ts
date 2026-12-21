import { isMap, isSeq, parseDocument, visit } from 'yaml';

/**
 * Start of the message the backend sends when a configuration refers to
 * environment variables the portal process does not have. The frontend reads
 * the names after it, so the wording before the colon must stay as is.
 */
export const MISSING_ENVIRONMENT_VARIABLES_PREFIX =
  'Missing environment variables in the portal pod';

type Environment = Record<string, string | undefined>;

// Same split as the substitution of @backstage/config-loader: `$${...}` is an
// escaped literal, `${NAME}` reads the variable and `${NAME:-fallback}` uses
// the fallback when the variable is unset or empty.
const SUBSTITUTION = /(\$?\$\{[^{}]*\})/;

function missingInString(value: string, env: Environment): string[] {
  const parts = value.split(SUBSTITUTION);
  const missing: string[] = [];
  for (let i = 1; i < parts.length; i += 2) {
    const part = parts[i];
    if (part.startsWith('$$')) continue;
    const fallbackAt = part.indexOf(':-');
    if (fallbackAt > -1) {
      const name = part.slice(2, fallbackAt).trim();
      const fallback = part.slice(fallbackAt + 2, -1).trim();
      if (!env[name] && !fallback) missing.push(name);
    } else {
      const name = part.slice(2, -1).trim();
      if (env[name] === undefined) missing.push(name);
    }
  }
  return missing;
}

/**
 * Names of the environment variables that a package or plugin configuration
 * reads with `${NAME}` and that are not set in `env`, in order of first use.
 * Only values are checked, as Backstage substitutes only values; entries with
 * `disabled: true` are skipped, as the portal does not load them. Text that is
 * not valid YAML gives an empty list: the format checks report it.
 */
export function findMissingEnvironmentVariables(
  configYaml: string,
  env: Environment = process.env,
): string[] {
  const doc = parseDocument(configYaml);
  if (doc.errors.length > 0) return [];
  let entries: unknown[] = [];
  if (isSeq(doc.contents)) entries = doc.contents.items;
  else if (isMap(doc.contents)) {
    const plugins = doc.contents.get('plugins');
    entries = isSeq(plugins) ? plugins.items : [doc.contents];
  }
  const missing = new Set<string>();
  for (const entry of entries) {
    if (!isMap(entry) || entry.get('disabled') === true) continue;
    visit(entry, {
      Scalar(key, node) {
        if (key === 'key' || typeof node.value !== 'string') return;
        missingInString(node.value, env).forEach(name => missing.add(name));
      },
    });
  }
  return [...missing];
}

/** The message of the InputError the configuration routes answer with. */
export function missingEnvironmentVariablesMessage(names: string[]): string {
  return (
    `${MISSING_ENVIRONMENT_VARIABLES_PREFIX}: ${names.join(', ')}. ` +
    'Create them as environment variables of the portal pod and restart it before installing: ' +
    'a variable added to the pod is only read after the restart. ' +
    'Passwords, tokens and client secrets must also be pod variables, not values typed in the editor, ' +
    'because the editor content is stored in the database as plain text.'
  );
}
