import type {
  SchedulerService,
  ServiceFactory,
} from '@backstage/backend-plugin-api';
import type { JsonObject } from '@backstage/types';
import http from 'node:http';
import { AddressInfo } from 'node:net';
import {
  mockCredentials,
  mockServices,
  startTestBackend,
  TestDatabases,
} from '@backstage/backend-test-utils';
import { catalogServiceMock } from '@backstage/plugin-catalog-node/testUtils';
import { AuthorizeResult } from '@backstage/plugin-permission-common';
import request from 'supertest';
import { platformValuePlugin } from './plugin';

const databases = TestDatabases.create({ ids: ['SQLITE_3'] });

async function startPlatformValue(
  options: { config?: JsonObject; scheduler?: ServiceFactory } = {},
) {
  return startTestBackend({
    features: [
      platformValuePlugin,
      ...(options.config
        ? [mockServices.rootConfig.factory({ data: options.config })]
        : []),
      mockServices.database.factory({
        knex: await databases.init('SQLITE_3'),
      }),
      catalogServiceMock.factory(),
      mockServices.discovery.factory(),
      mockServices.permissions.factory({ result: AuthorizeResult.ALLOW }),
      options.scheduler ??
        mockServices.scheduler.factory({ skipTaskRunOnStartup: true }),
    ],
  });
}

describe('platform value plugin', () => {
  it('answers the health check without credentials', async () => {
    const { server } = await startPlatformValue();

    const response = await request(server)
      .get('/api/platform-value/health')
      .set('Authorization', mockCredentials.none.header());

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ status: 'ok' });
  });

  it('refuses an unauthenticated overview request', async () => {
    const { server } = await startPlatformValue();

    const response = await request(server)
      .get('/api/platform-value/overview')
      .set('Authorization', mockCredentials.none.header());

    expect(response.status).toBe(401);
  });

  it('serves an overview from the migrated store, with no time saved before the first collection', async () => {
    const { server } = await startPlatformValue();

    const response = await request(server).get(
      '/api/platform-value/overview?days=7',
    );

    expect(response.status).toBe(200);
    expect(response.body.timeZone).toBe('UTC');
    expect(
      response.body.collection.sources.map(
        (source: { id: string }) => source.id,
      ),
    ).toEqual(['scaffolder', 'prometheus', 'loki']);
    expect(
      response.body.pillars.find(
        (pillar: { pillar: string }) => pillar.pillar === 'time-saved',
      ),
    ).toMatchObject({
      state: 'connected',
      headline: {
        measure: { id: 'time-saved' },
        period: {
          reading: { status: 'no-data', reason: 'not-collected' },
          collectedDays: 0,
          days: 7,
        },
      },
    });
  });

  it('serves the currency code of a measure in the currency unit', async () => {
    const { server } = await startPlatformValue({
      config: {
        platformValue: {
          measures: [
            {
              id: 'idle-spend',
              title: 'Idle spend avoided',
              category: 'loss-avoided',
              unit: 'currency',
              currency: 'EUR',
              source: 'prometheus',
              query: 'sum(idle_spend)',
            },
          ],
        },
      },
    });

    const response = await request(server).get(
      '/api/platform-value/overview?days=7',
    );

    expect(response.status).toBe(200);
    expect(
      response.body.pillars.find(
        (pillar: { pillar: string }) => pillar.pillar === 'loss-avoided',
      ).measures[0].measure,
    ).toMatchObject({ id: 'idle-spend', unit: { currency: 'EUR' } });
  });

  it('stops a scheduled collection when the scheduler cancels it, and records the abort', async () => {
    let onRequest: () => void = () => {};
    const requested = new Promise<void>(resolve => {
      onRequest = resolve;
    });
    // A source that accepts the request and never answers.
    const upstream = http.createServer(() => onRequest());
    await new Promise<void>(resolve =>
      upstream.listen(0, '127.0.0.1', resolve),
    );
    const { port } = upstream.address() as AddressInfo;
    // The scheduler mock runs the task with a signal that cancelTask aborts.
    const scheduler = mockServices.scheduler() as SchedulerService & {
      factory: (options: { skipTaskRunOnStartup: boolean }) => ServiceFactory;
    };

    try {
      const { server } = await startPlatformValue({
        config: {
          platformValue: {
            sources: {
              prometheus: { baseUrl: `http://127.0.0.1:${port}` },
            },
            measures: [
              {
                id: 'requests',
                title: 'Requests',
                category: 'queue-avoided',
                unit: 'count',
                source: 'prometheus',
                query: 'up',
              },
            ],
          },
        },
        scheduler: scheduler.factory({ skipTaskRunOnStartup: true }),
      });

      const running = scheduler.triggerTask('platform-value:collect');
      await requested;
      await scheduler.cancelTask('platform-value:collect');
      await running;

      const response = await request(server).get(
        '/api/platform-value/collection',
      );
      expect(
        response.body.sources.find(
          (source: { id: string }) => source.id === 'prometheus',
        ),
      ).toMatchObject({ lastError: expect.stringMatching(/aborted/) });
    } finally {
      upstream.closeAllConnections();
      upstream.close();
    }
  });

  it('accepts a request to collect now', async () => {
    const { server } = await startPlatformValue();

    const response = await request(server).post('/api/platform-value/collect');

    expect(response.status).toBe(202);
  });
});
