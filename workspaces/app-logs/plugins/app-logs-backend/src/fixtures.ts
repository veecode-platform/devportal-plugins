import type { Entity } from '@backstage/catalog-model';
import { ConfigReader } from '@backstage/config';
import type { JsonObject } from '@backstage/types';
import { type AppLogsSettings, readAppLogsConfig } from './config';
import type { LogLine } from './loki';

export const NOW = Date.parse('2026-03-04T18:00:00Z');
export const LOCATION =
  'https://gitlab.example.com/example-org/apps/{app}/-/blob/main/';

export function settingsWith(overrides: JsonObject = {}): AppLogsSettings {
  return readAppLogsConfig(
    new ConfigReader({
      appLogs: {
        loki: { baseUrl: 'http://loki.example.internal:3100' },
        app: {
          location: LOCATION,
          labels: { namespace: '{app}' },
          kubernetesNamespace: '{app}',
        },
        startFailures: ['cannot open the shop', 'SCHEMA_UPGRADE_FAILED'],
        ownCode: ['com.example.shop', '/srv/shop/'],
        ...overrides,
      },
    }),
  );
}

export function systemOf(
  name: string,
  overrides: Partial<Entity> = {},
): Entity {
  return {
    apiVersion: 'backstage.io/v1alpha1',
    kind: 'System',
    metadata: {
      name,
      namespace: 'default',
      annotations: {
        'backstage.io/managed-by-location': `url:https://gitlab.example.com/example-org/apps/${name}/-/blob/main/catalog-info.yaml`,
      },
    },
    spec: { owner: 'user:default/jane' },
    ...overrides,
  };
}

/** A log line `seconds` after NOW minus one hour. */
export function lineAt(
  seconds: number,
  text: string,
  from: Partial<LogLine> = {},
): LogLine {
  return {
    time: NOW - 3600_000 + seconds * 1000,
    text,
    resource: 'shop-back',
    container: 'app',
    pod: 'shop-back-1',
    ...from,
  };
}

export const PROXY = {
  resource: 'shop-front',
  container: 'oauth2-proxy',
  pod: 'shop-front-1',
};

export function accessLine(options: {
  method?: string;
  path: string;
  status: number;
  user?: string;
  agent?: string;
  /** The caller chooses it, as with any header. */
  id?: string;
  seconds?: number;
}): string {
  const { method = 'GET', path, status, user = '[email]' } = options;
  const agent = options.agent ?? 'Mozilla/5.0 (X11; Linux x86_64)';
  const id = options.id ?? '0b8cfe1c-7c3f-4a43-9d7a-0d2c44f1a001';
  return `10.0.0.9:40780 - ${id} - ${user} [2026/03/04 17:00:00] shop.example.com ${method} / "${path}" HTTP/1.1 "${agent}" ${status} 120 ${(
    options.seconds ?? 0.02
  ).toFixed(3)}`;
}

export function pinoLine(
  level: number,
  msg: string,
  rest: JsonObject = {},
): string {
  return JSON.stringify({
    level,
    time: 1,
    pid: 1,
    hostname: 'shop-back-1',
    ...rest,
    msg,
  });
}

/** An expression of a query, as Loki reads it. */
export function fromLoki(source: string): RegExp {
  return source.startsWith('(?i)')
    ? new RegExp(source.slice(4), 'i')
    : new RegExp(source);
}

export const NODE_STACK = [
  "TypeError: Cannot read properties of undefined (reading 'toFixed')",
  '    at saveOrder (/srv/shop/orders.js:42:18)',
  '    at Layer.handle (/app/node_modules/router/lib/layer.js:152:17)',
  '    at next (/app/node_modules/router/lib/route.js:157:13)',
].join('\n');

/** What a Node service and its login proxy write when one save fails. */
export function failedSave(seconds: number, trace: string): LogLine[] {
  return [
    lineAt(
      seconds,
      pinoLine(50, 'could not finish the request', {
        err: {
          type: 'TypeError',
          status: 500,
          message: "Cannot read properties of undefined (reading 'toFixed')",
          stack: NODE_STACK,
        },
        trace_id: trace,
      }),
    ),
    lineAt(
      seconds + 0.002,
      pinoLine(30, 'request errored', {
        req: { id: 7, method: 'POST', url: '/api/orders' },
        res: { statusCode: 500 },
        err: {
          type: 'Error',
          message: 'failed with status code 500',
          stack:
            'Error: failed with status code 500\n    at onResFinished (/app/node_modules/pino-http/logger.js:115:39)',
        },
        responseTime: 12,
        trace_id: trace,
      }),
    ),
    lineAt(
      seconds + 0.01,
      accessLine({ method: 'POST', path: '/api/orders', status: 500 }),
      PROXY,
    ),
  ];
}
