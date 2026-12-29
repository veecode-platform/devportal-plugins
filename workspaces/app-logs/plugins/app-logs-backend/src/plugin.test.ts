import { createServiceFactory } from '@backstage/backend-plugin-api';
import { actionsRegistryServiceRef } from '@backstage/backend-plugin-api/alpha';
import {
  mockCredentials,
  mockServices,
  startTestBackend,
} from '@backstage/backend-test-utils';
import { catalogServiceMock } from '@backstage/plugin-catalog-node/testUtils';
import request from 'supertest';
import { z } from 'zod/v3';
import { systemOf } from './fixtures';
import plugin from './index';

const APP_LOGS = {
  loki: { baseUrl: 'http://loki.example.internal:3100' },
  app: {
    location: 'https://gitlab.example.com/example-org/apps/{app}/-/',
    labels: { namespace: '{app}' },
  },
};

async function start(
  appLogs: object,
  owner = 'user:default/mock',
  others: object = {},
) {
  const register = jest.fn();
  const auditor = mockServices.auditor.mock();
  const success = jest.fn();
  const fail = jest.fn();
  auditor.createEvent.mockResolvedValue({ success, fail });
  const logger = mockServices.logger.mock();
  logger.child.mockReturnValue(logger);
  const { server } = await startTestBackend({
    features: [
      plugin,
      catalogServiceMock.factory({
        entities: [{ ...systemOf('shop'), spec: { owner } }],
      }),
      mockServices.rootConfig.factory({
        data: { appLogs, ...others } as never,
      }),
      auditor.factory,
      createServiceFactory({
        service: actionsRegistryServiceRef,
        deps: {},
        factory: () => ({ register }),
      }),
      mockServices.rootLogger.factory(),
      createServiceFactory({
        service: mockServices.logger.factory().service as never,
        deps: {},
        factory: () => logger as never,
      }),
    ],
  });
  return { register, auditor, success, fail, logger, server };
}

/** The fields of a schema that nothing describes, each by its path. */
function undescribed(schema: z.ZodTypeAny, path = ''): string[] {
  if (schema instanceof z.ZodOptional) {
    return undescribed(schema.unwrap(), path);
  }
  if (schema instanceof z.ZodArray) {
    return undescribed(schema.element, `${path}[]`);
  }
  if (!(schema instanceof z.ZodObject)) {
    return [];
  }
  return Object.entries<z.ZodTypeAny>(schema.shape).flatMap(([key, field]) => [
    ...(field.description ? [] : [`${path}.${key}`]),
    ...undescribed(field, `${path}.${key}`),
  ]);
}

describe('appLogsPlugin', () => {
  const realFetch = globalThis.fetch;
  const lokiFetch = jest.fn();

  beforeEach(() => {
    lokiFetch.mockReset();
    lokiFetch.mockImplementation(async () =>
      Response.json({ status: 'success', data: { result: [] } }),
    );
    globalThis.fetch = lokiFetch as never;
  });
  afterEach(() => {
    globalThis.fetch = realFetch;
  });

  it('answers with what its own schema promises, and records who read what', async () => {
    const { register, auditor, success, server } = await start(APP_LOGS);
    const [action] = register.mock.calls[0];

    const { output } = await action.action({
      input: action.schema.input(z).parse({ app: 'shop', search: 'order 7' }),
      credentials: mockCredentials.user(),
    });

    expect(action).toMatchObject({
      name: 'get-app-logs',
      attributes: { readOnly: true },
    });
    expect(action.schema.output(z).strict().parse(output)).toMatchObject({
      app: 'system:default/shop',
      logsRead: true,
    });
    const event = auditor.createEvent.mock.calls[0][0];
    expect(event).toEqual({
      eventId: 'app-logs-read',
      severityLevel: 'medium',
      meta: { app: 'shop', reader: 'user:default/mock' },
    });
    expect(success).toHaveBeenCalledWith({ meta: { access: 'owner' } });
    await request(server).get('/api/app-logs/health').expect(200);
  });

  it('defines each field of its answer, and says from when on a request is slow', async () => {
    const { register } = await start({ ...APP_LOGS, slowRequestSeconds: 7 });
    const output = register.mock.calls[0][0].schema.output(z);

    expect(undescribed(output)).toEqual([]);
    expect(output.shape.requests.shape.slow.description).toMatch(
      /7 seconds.*appLogs\.slowRequestSeconds/,
    );
  });

  it('says at the start which key is missing to know whether an app runs', async () => {
    const said = (logger: { info: jest.Mock }) =>
      logger.info.mock.calls.filter(([text]) =>
        /appLogs\.app\.kubernetesNamespace is not set/.test(text),
      );

    const unset = await start(APP_LOGS);
    const set = await start({
      ...APP_LOGS,
      app: { ...APP_LOGS.app, kubernetesNamespace: '{app}' },
    });

    expect(said(unset.logger as never)).toHaveLength(1);
    expect(said(set.logger as never)).toHaveLength(0);
  });

  it.each([
    [true, {}, 1],
    [true, { permission: { enabled: true } }, 0],
    [false, {}, 0],
  ])(
    'says at the start that readAll needs the permission framework: %s with %p',
    async (readAll, others, times) => {
      const { logger } = await start(
        { ...APP_LOGS, readAll },
        undefined,
        others,
      );

      expect(
        logger.warn.mock.calls.filter(([text]) =>
          /appLogs\.readAll.*permission\.enabled/.test(text),
        ),
      ).toHaveLength(times);
    },
  );

  it('reads nothing of an app of someone else, and records the refusal', async () => {
    const { register, auditor, fail } = await start(
      APP_LOGS,
      'user:default/john',
    );
    const [action] = register.mock.calls[0];

    await expect(
      action.action({
        input: { app: 'shop' },
        credentials: mockCredentials.user(),
      }),
    ).rejects.toThrow(/does not own/);

    expect(lokiFetch).not.toHaveBeenCalled();
    const [{ error }] = fail.mock.calls[0];
    expect(error).toMatchObject({ message: 'NotAllowedError' });
    expect(error.stack).toBeUndefined();
    expect(auditor.createEvent.mock.calls[0][0].meta).toMatchObject({
      reader: 'user:default/mock',
    });
  });

  it.each([
    ['is missing', {}],
    ['has the wrong shape', { ...APP_LOGS, redact: { document: 'x' } }],
  ])(
    'starts, with no action, when the configuration %s',
    async (_case, appLogs) => {
      const { register, logger, server } = await start(appLogs);

      expect(register).not.toHaveBeenCalled();
      expect(logger.error).toHaveBeenCalledWith(
        expect.stringMatching(/not registered: appLogs\./),
      );
      await request(server).get('/api/app-logs/health').expect(200);
    },
  );

  it('refuses a parameter that it does not have', async () => {
    const { register } = await start(APP_LOGS);
    const [action] = register.mock.calls[0];

    expect(
      action.schema.input(z).safeParse({ app: 'shop', namespace: 'x' }).success,
    ).toBe(false);
    await expect(
      action.action({
        input: { app: 'shop', namespace: 'x' },
        credentials: mockCredentials.user(),
      }),
    ).rejects.toThrow(/Unrecognized key.*namespace/);
  });
});
