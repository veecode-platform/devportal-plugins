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

async function startPlatformValue() {
  return startTestBackend({
    features: [
      platformValuePlugin,
      mockServices.database.factory({
        knex: await databases.init('SQLITE_3'),
      }),
      catalogServiceMock.factory(),
      mockServices.discovery.factory(),
      mockServices.permissions.factory({ result: AuthorizeResult.ALLOW }),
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

  it('refuses an unauthenticated summary request', async () => {
    const { server } = await startPlatformValue();

    const response = await request(server)
      .get('/api/platform-value/summary')
      .set('Authorization', mockCredentials.none.header());

    expect(response.status).toBe(401);
  });

  it('serves a summary from the migrated store, with no time saved before the first collection', async () => {
    const { server } = await startPlatformValue();

    const response = await request(server).get(
      '/api/platform-value/summary?days=7',
    );

    expect(response.status).toBe(200);
    expect(response.body.timeZone).toBe('UTC');
    expect(
      response.body.sources.map((source: { id: string }) => source.id),
    ).toEqual(['scaffolder', 'prometheus', 'loki']);
    expect(
      response.body.measures.find(
        (measure: { id: string }) => measure.id === 'time-saved',
      ),
    ).toMatchObject({
      reading: { status: 'no-data', reason: 'not collected yet' },
      daysWithData: 0,
    });
  });

  it('accepts a request to collect now', async () => {
    const { server } = await startPlatformValue();

    const response = await request(server).post('/api/platform-value/collect');

    expect(response.status).toBe(202);
  });
});
