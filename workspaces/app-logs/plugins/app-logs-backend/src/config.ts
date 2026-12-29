import type { Config } from '@backstage/config';
import { IANAZone } from 'luxon';
import { z } from 'zod/v3';

export const APP_PLACEHOLDER = '{app}';

/** Lookaround, empty classes, more than 1000 repetitions and the escapes that RE2 does not have or reads in another way. */
const NOT_IN_LOKI =
  /\(\?<?[=!]|\[\^?\]|\{(?:\d+,)?(?!1000\D)\d{4,}|\\[^\W_0bBdDfnrsStvwWx]/;

/** The paths that health checks usually call. */
const DEFAULT_HEALTH_PATHS = [
  '/(?:health|healthz|ready|readyz|livez|ping|metrics)',
  '/oauth2/(?:ready|ping)',
  '/actuator/health(?:/[a-z]+)?',
];

const IPV4 = '[0-9]{1,3}(?:\\.[0-9]{1,3}){3}';
/** With `::` or eight groups, so the time that starts the line of a logger is none. */
const IPV6 =
  '(?:(?:(?:[0-9a-fA-F]{1,4}:){1,7}|:):[0-9a-fA-F:.]{0,39}|(?:[0-9a-fA-F]{1,4}:){7}[0-9a-fA-F]{1,4})';

/**
 * An address of the network, for Loki too, with a port or without one. No text
 * may match it in two ways: it repeats, and a hostile line would try them all.
 */
export const NETWORK_ADDRESS = `(?:(?:${IPV4}|\\[${IPV6}\\])(?::[0-9]{1,5})?|${IPV6})`;

/**
 * An access line of oauth2-proxy up to its path, for Loki: the address, an id
 * that the caller may choose, the user, the time, the host, the method and the
 * upstream. Text of the app that only quotes the end of such a line is not one.
 */
export function proxyAccess(user: string): string {
  return `^${NETWORK_ADDRESS} - .* - ${user} \\[[0-9/]{10} [0-9:]{8}\\] \\S+ \\S+ \\S+ "`;
}

/** A visitor may type braces and fields, but in JSON they stay inside a text. */
const JSON_TEXT = '"(?:[^"\\\\]|\\\\.)*"';
const SIMPLE_FIELD = `"[^"]*":(?:${JSON_TEXT}|[^"'{},]+)`;

/**
 * What an object of JSON holds, with others in it up to `depth` deep, for Loki
 * too. JSON has no single quote outside of a text, and a printed object of Node
 * does.
 */
function jsonFields(depth: number): string {
  const nested = depth > 0 ? `|\\{${jsonFields(depth - 1)}\\}` : '';
  return `(?:[^"'{}]|${JSON_TEXT}${nested})*`;
}

/** What common servers and login proxies write about a health check that passed. */
function healthChecksOn(paths: string[]): string[] {
  const path = `(?:${paths.join('|')})`;
  return [
    // The path and the status of the request of the line itself, and of none
    // that it quotes. The path is looked for in the first fields only: each
    // place where it may be has the rest of the line read again.
    `^\\{${jsonFields(
      3,
    )}"req":\\{(?:${SIMPLE_FIELD},){0,9}"url":"${path}"${jsonFields(
      1,
    )}\\}(?:,${SIMPLE_FIELD})*,"res":\\{"statusCode":2[0-9][0-9]`,
    `${proxyAccess(
      '\\S+',
    )}${path}" HTTP/[0-9.]+ "[^"]*" 2[0-9][0-9] [0-9]+ [0-9.]+$`,
  ];
}

/** Lines that say nothing about the app: telemetry agents and the housekeeping of oauth2-proxy. */
const DEFAULT_NOISE = [
  '\\[otel\\.javaagent',
  'io\\.opentelemetry\\.',
  'OTLPExporterError',
  'MetadataLookupWarning: ',
  '\\] Refreshing session - User: ',
  '\\] WARNING: Multiple cookies are required for this session',
  '\\] No valid authentication in request\\. ',
];
const DEFAULT_START_FAILURES = [
  'APPLICATION FAILED TO START',
  'listen EADDRINUSE: address already in use',
  "Cannot find module '",
];

const label = z
  .string()
  .regex(/^[A-Za-z_][A-Za-z0-9_]*$/, 'must be a Loki label name');
const regexText = z
  .string()
  .min(1)
  .max(500)
  .refine(isRegex, 'is not a valid regular expression');
/** Loki refuses every question that holds one expression that it cannot read. */
const lokiRegex = regexText.refine(
  source => !NOT_IN_LOKI.test(source.replaceAll('\\\\', '')),
  'holds something that Loki (RE2) does not take, such as a lookahead or a back reference',
);
const withApp = z
  .string()
  .refine(
    text => text.includes(APP_PLACEHOLDER),
    `must hold ${APP_PLACEHOLDER}`,
  );
/** A word of the person's language, and never an expression. */
const word = z
  .string()
  .regex(/^[\p{L}\d_-]{2,40}$/u, 'must be one word of 2 to 40 characters');
const clock = z
  .string()
  .regex(/^(?:[01][0-9]|2[0-3]):[0-5][0-9]$/, 'must be a time such as 08:00');

const WEEKDAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'] as const;

const settingsSchema = z
  .object({
    loki: z
      .object({
        baseUrl: z
          .string()
          .url()
          .regex(/^https?:\/\//, 'must be an http or https address')
          .regex(
            /^[^@]*$|^\w+:\/\/[^/?#@]+[/?#]/,
            'must hold no user and no password: send them in appLogs.loki.headers',
          )
          .transform(url => url.replace(/(?<!\/)\/+$/, '')),
        headers: z.record(z.string()).default({}),
        maxConcurrentQueries: z.number().int().min(1).max(20).default(2),
        timeoutSeconds: z.number().int().min(1).max(60).default(20),
        maxResponseBytes: z
          .number()
          .int()
          .min(65536)
          .max(33554432)
          .default(4194304),
      })
      .strict(),
    app: z
      .object({
        entityKind: z.enum(['System', 'Component']).default('System'),
        entityNamespace: z.string().min(1).default('default'),
        location: z
          .string()
          .refine(
            namesOneRepository,
            `must be an http or https address, with no password and no #, whose host, path or query changes with ${APP_PLACEHOLDER}`,
          ),
        labels: z
          .record(z.string().min(1))
          .refine(
            labels =>
              Object.keys(labels).every(key => label.safeParse(key).success),
            'has a key that is not a Loki label name',
          )
          .refine(
            labels =>
              Object.values(labels).some(
                value => withApp.safeParse(value).success,
              ),
            `must have a value that holds ${APP_PLACEHOLDER}`,
          ),
        pieceLabel: label.default('app'),
        containerLabel: label.default('container'),
        container: z.string().min(1).optional(),
        proxyContainers: z.array(z.string().min(1)).default(['oauth2-proxy']),
        signInPath: z
          .string()
          .regex(/^\/.+\/$/, 'must start and end with a slash')
          .default('/oauth2/'),
        versionIsCommit: z.boolean().default(false),
        podLabel: label.default('pod'),
        kubernetesNamespace: withApp.optional(),
        kubernetesCluster: z.string().min(1).optional(),
      })
      .strict(),
    readAll: z.boolean().default(false),
    healthPaths: z
      .array(
        lokiRegex.refine(
          path => path.startsWith('/') && !/(?<!\\)\$$/.test(path),
          'must be for a whole path, which starts with a slash, and needs no ^ or $',
        ),
      )
      .min(1)
      .max(20)
      .default(DEFAULT_HEALTH_PATHS),
    healthChecks: z.array(lokiRegex).max(20).optional(),
    noise: z.array(regexText).max(50).default(DEFAULT_NOISE),
    startFailures: z.array(lokiRegex).max(20).default(DEFAULT_START_FAILURES),
    failures: z.array(lokiRegex).max(20).default([]),
    ownCode: z.array(z.string().min(1).max(200)).max(20).default([]),
    redact: z
      .array(
        z
          .object({
            name: z
              .string()
              .regex(
                /^[a-z][a-z0-9-]{0,30}$/,
                'may contain only lowercase letters, digits and hyphens',
              ),
            pattern: regexText,
          })
          .strict(),
      )
      .max(20)
      .default([]),
    secretNames: z.array(word).max(50).default([]),
    messageWords: z.array(word).max(200).default([]),
    supportContact: z
      .string()
      .regex(/^[^\r\n.]{2,80}$/, 'must be a few words with no full stop')
      .default('whoever runs this portal'),
    retentionHours: z.number().int().min(1).max(8760).optional(),
    timeZone: z
      .string()
      .refine(zone => IANAZone.isValidZone(zone), 'is not a time zone')
      .default('UTC'),
    schedule: z
      .object({
        days: z.array(z.enum(WEEKDAYS)).min(1),
        from: clock,
        to: clock,
      })
      .strict()
      .refine(schedule => schedule.from < schedule.to, {
        message: 'must be before "to", on the same day',
        path: ['from'],
      })
      .optional(),
    slowRequestSeconds: z.number().min(0.1).max(600).default(3),
    cacheSeconds: z.number().int().min(0).max(600).default(30),
  })
  .strict()
  .transform(settings => ({
    ...settings,
    healthChecks: settings.healthChecks ?? healthChecksOn(settings.healthPaths),
  }));

export type AppLogsSettings = z.infer<typeof settingsSchema>;
export type Schedule = NonNullable<AppLogsSettings['schedule']>;
export { WEEKDAYS };

/** Puts the name of the app in a value of the configuration. */
export function withAppName(text: string, app: string): string {
  return text.replaceAll(APP_PLACEHOLDER, app);
}

/**
 * Reads `appLogs`. The backend keeps running when this throws: the plugin
 * then registers no action and says why in its log.
 */
export function readAppLogsConfig(config: Config): AppLogsSettings {
  const parsed = settingsSchema.safeParse(config.getOptional('appLogs') ?? {});
  if (!parsed.success) {
    const issues = parsed.error.issues.map(
      issue => `appLogs.${issue.path.join('.')}: ${issue.message}`,
    );
    throw new Error(issues.join('; '));
  }
  return parsed.data;
}

/** An address that is the same for two apps would give each owner the logs of both. */
function namesOneRepository(location: string): boolean {
  if (location.includes('#')) {
    return false;
  }
  try {
    const [one, other] = ['app-a', 'app-b'].map(
      app => new URL(withAppName(location, app)),
    );
    return (
      /^https?:$/.test(one.protocol) &&
      !one.username &&
      !one.password &&
      one.href !== other.href
    );
  } catch {
    return false;
  }
}

function isRegex(source: string): boolean {
  try {
    return Boolean(new RegExp(source));
  } catch {
    return false;
  }
}
