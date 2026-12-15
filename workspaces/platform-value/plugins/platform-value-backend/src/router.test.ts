import {
  mockCredentials,
  mockErrorHandler,
  mockServices,
} from '@backstage/backend-test-utils';
import { AuthorizeResult } from '@backstage/plugin-permission-common';
import {
  CollectionReport,
  ValueOverview,
} from '@veecode-platform/backstage-plugin-platform-value-common';
import express from 'express';
import request from 'supertest';
import { createRouter, RouterService } from './router';

const collection: CollectionReport = {
  state: 'up-to-date',
  configuredSources: 1,
  totalSources: 3,
  lastSuccessAt: '2026-12-15T06:00:00.000Z',
  sources: [
    {
      id: 'scaffolder',
      state: 'up-to-date',
      lastRunAt: '2026-12-15T06:00:00.000Z',
      lastSuccessAt: '2026-12-15T06:00:00.000Z',
      coveredFrom: '2026-12-01',
      measureIds: ['time-saved'],
    },
  ],
};

const overview: ValueOverview = {
  period: { from: '2026-12-12', to: '2026-12-15' },
  today: '2026-12-15',
  timeZone: 'UTC',
  granularity: 'day',
  pillars: [],
  templates: [],
  rules: { excludedGroups: [], excludedUsers: [] },
  collection,
};

function fakeService() {
  const getOverview = jest.fn(async (_days: number) => overview);
  const getCollection = jest.fn(async () => collection);
  const triggerCollection = jest.fn(async () => {});
  const service: RouterService = {
    getOverview,
    getCollection,
    triggerCollection,
  };
  return { service, getOverview, getCollection, triggerCollection };
}

async function appWith(
  result: AuthorizeResult.ALLOW | AuthorizeResult.DENY = AuthorizeResult.ALLOW,
) {
  const fake = fakeService();
  const router = await createRouter({
    httpAuth: mockServices.httpAuth(),
    permissions: mockServices.permissions({ result }),
    service: fake.service,
    logger: mockServices.logger.mock(),
  });
  const app = express();
  app.use(router);
  app.use(mockErrorHandler());
  return { app, ...fake };
}

describe('platform value router', () => {
  it('answers the health check without credentials', async () => {
    const { app } = await appWith();

    const response = await request(app)
      .get('/health')
      .set('Authorization', mockCredentials.none.header());

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ status: 'ok' });
  });

  it('reads the overview for 28 days when no days are given', async () => {
    const { app, getOverview } = await appWith();

    const response = await request(app).get('/overview');

    expect(getOverview).toHaveBeenCalledWith(28);
    expect(response.status).toBe(200);
    expect(response.body).toEqual(overview);
  });

  it.each([1, 7, 366])('passes days=%p to the service', async days => {
    const { app, getOverview } = await appWith();

    const response = await request(app).get(`/overview?days=${days}`);

    expect(response.status).toBe(200);
    expect(getOverview).toHaveBeenCalledWith(days);
  });

  it.each(['0', '367', '-3', '1.5', 'abc', ''])(
    'rejects days=%p with a 400 before reading anything',
    async days => {
      const { app, getOverview } = await appWith();

      const response = await request(app).get(`/overview?days=${days}`);

      expect(response.status).toBe(400);
      expect(getOverview).not.toHaveBeenCalled();
    },
  );

  it('answers the collection report', async () => {
    const { app, getCollection } = await appWith();

    const response = await request(app).get('/collection');

    expect(response.status).toBe(200);
    expect(response.body).toEqual(collection);
    expect(getCollection).toHaveBeenCalledTimes(1);
  });

  it('starts a collection and answers 202', async () => {
    const { app, triggerCollection } = await appWith();

    const response = await request(app).post('/collect');

    expect(response.status).toBe(202);
    expect(triggerCollection).toHaveBeenCalledTimes(1);
  });

  it('refuses requests without credentials', async () => {
    const { app, getOverview, getCollection, triggerCollection } =
      await appWith();

    const overviewResponse = await request(app)
      .get('/overview')
      .set('Authorization', mockCredentials.none.header());
    const collectionResponse = await request(app)
      .get('/collection')
      .set('Authorization', mockCredentials.none.header());
    const collect = await request(app)
      .post('/collect')
      .set('Authorization', mockCredentials.none.header());

    expect(overviewResponse.status).toBe(401);
    expect(collectionResponse.status).toBe(401);
    expect(collect.status).toBe(401);
    expect(getOverview).not.toHaveBeenCalled();
    expect(getCollection).not.toHaveBeenCalled();
    expect(triggerCollection).not.toHaveBeenCalled();
  });

  it('refuses a user the read permission is denied, on every route', async () => {
    const { app, getOverview, getCollection, triggerCollection } =
      await appWith(AuthorizeResult.DENY);

    expect((await request(app).get('/overview')).status).toBe(403);
    expect((await request(app).get('/collection')).status).toBe(403);
    expect((await request(app).post('/collect')).status).toBe(403);
    expect(getOverview).not.toHaveBeenCalled();
    expect(getCollection).not.toHaveBeenCalled();
    expect(triggerCollection).not.toHaveBeenCalled();
  });

  it.each(['/summary', '/time-saved', '/measures/requests/series?days=3'])(
    'no longer serves the removed route %s',
    async path => {
      const { app, getOverview, getCollection } = await appWith();

      const response = await request(app).get(path);

      expect(response.status).toBe(404);
      expect(getOverview).not.toHaveBeenCalled();
      expect(getCollection).not.toHaveBeenCalled();
    },
  );
});
