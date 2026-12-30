import { Config } from '@backstage/config';

export type ResolvedKongConnection = {
  kongAddr: string;
  headers: string; // deck --headers format: "Key1:Value1,Key2:Value2"
};

export function resolveKongInstance(
  config: Config,
  instanceId: string,
): ResolvedKongConnection {
  const instances = config.getConfigArray('kong.instances');
  const instance = instances.find(c => c.getString('id') === instanceId);
  if (!instance) {
    throw new Error(
      `Kong instance '${instanceId}' not found in kong.instances config`,
    );
  }

  const apiBaseUrl = instance.getString('apiBaseUrl');
  const workspace = instance.getOptionalString('workspace');
  const kongAddr = workspace
    ? `${apiBaseUrl.replace(/\/$/, '')}/${workspace}`
    : apiBaseUrl;

  // Build deck --headers value
  const headerParts: string[] = [];
  if (instance.has('auth.kongAdmin')) {
    const token = instance.getString('auth.kongAdmin');
    if (token) headerParts.push(`Kong-Admin-Token:${token}`);
  } else if (instance.has('auth.custom')) {
    const header = instance.getString('auth.custom.header');
    const value = instance.getString('auth.custom.value');
    headerParts.push(`${header}:${value}`);
  }

  return {
    kongAddr,
    headers: headerParts.join(','),
  };
}

const CONNECTION_FLAG =
  /(?:^|\s)(--(?:kong-addr|headers|kong-admin-token|config|konnect-[\w-]+))(?=[=\s]|$)/;

/**
 * Refuses the deck flags that change where a call goes or which headers it
 * carries: with a registered instance, both come from `kong.instances`.
 *
 * The shell drops quotes and backslashes, and some shells expand braces, so the
 * names are matched without the former and braces are refused.
 */
export function assertFlagsKeepInstance(deckFlags: string): void {
  const flag = deckFlags.replace(/["'\\]/g, '').match(CONNECTION_FLAG)?.[1];
  if (flag) {
    throw new Error(
      `deckFlags cannot contain ${flag} together with kongInstance: the address and the headers come from kong.instances`,
    );
  }
  if (/[{}]/.test(deckFlags)) {
    throw new Error(
      'deckFlags cannot contain braces ({}) together with kongInstance',
    );
  }
}

/** The values of a deck headers list ("Key1:Value1,Key2:Value2"), a comma being also valid inside a value. */
function headerValues(headers: string): string[] {
  return [headers, ...headers.split(',')].map(header =>
    header.slice(header.indexOf(':') + 1),
  );
}

/** The credentials written in a deck command line, without the shell quoting. */
function flagCredentials(commandLine: string): string[] {
  const words = (
    commandLine.match(/(?:"[^"]*"|'[^']*'|\\.|[^\s"'\\])+/g) ?? []
  ).map(word => word.replace(/["'\\]/g, ''));
  return words.flatMap((word, index) => {
    const [, flag, inlineValue] =
      word.match(/^--(headers|kong-admin-token|konnect-token)(?:=(.*))?$/) ??
      [];
    if (!flag) return [];
    const value = inlineValue ?? words[index + 1] ?? '';
    return flag === 'headers' ? headerValues(value) : [value];
  });
}

/**
 * Replaces the credentials deck can receive with `[redacted]`: the headers of
 * the registered instance, the ones written in the command line, the `DECK_*`
 * variables, and the user and password of an address.
 *
 * Every text that comes from the command or from deck goes through it, because
 * deck and `exec` repeat the command line in their messages.
 */
export function redactCredentials(
  text: string,
  headers: string,
  commandLine: string,
): string {
  const credentials = [
    ...headerValues(headers),
    ...flagCredentials(commandLine),
    ...(process.env.DECK_HEADERS ?? '').split(/\s+/).flatMap(headerValues),
    process.env.DECK_KONG_ADMIN_TOKEN ?? '',
    process.env.DECK_KONNECT_TOKEN ?? '',
  ]
    .map(credential => credential.trim())
    .filter(Boolean)
    .sort((a, b) => b.length - a.length);
  return credentials
    .reduce(
      (redacted, credential) => redacted.split(credential).join('[redacted]'),
      text,
    )
    .replace(/\/\/[^/\s]+@/g, '//[redacted]@');
}
