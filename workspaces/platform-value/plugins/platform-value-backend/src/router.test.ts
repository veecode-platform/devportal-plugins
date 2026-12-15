import {
  mockCredentials,
  mockErrorHandler,
  mockServices,
} from '@backstage/backend-test-utils';
import { AuthorizeResult } from '@backstage/plugin-permission-common';
import {
  MeasureSeries,
  TimeSavedDetail,
  ValueSummary,
} from '@veecode-platform/backstage-plugin-platform-value-common';
import express from 'express';
import request from 'supertest';
import { createRouter, RouterService } from './router';

const summary: ValueSummary = {
  period: { from: '2026-12-12', to: '2026-12-15' },
  timeZone: 'UTC',
  measures: [],
  headlines: { 'time-saved': 'time-saved' },
  sources: [{ id: 'scaffolder', configured: true }],
};

const series: MeasureSeries = {
  measure: {
    id: 'requests',
    title: 'Requests',
    category: 'queue-avoided',
    kind: 'measured',
    unit: 'count',
    source: 'prometheus',
    aggregation: 'sum',
  },
  period: { from: '2026-12-13', to: '2026-12-15' },
  points: [],
};

const detail: TimeSavedDetail = {
  period: { from: '2026-12-01', to: '2026-12-15' },
  total: { status: 'ok', value: 0 },
  excludedGroups: [],
  templates: [],
  runs: [],
};

function fakeService() {
  const getSummary = jest.fn(async (_days: number) => summary);
  const getSeries = jest.fn(async (_id: string, _days: number) => series);
  const getTimeSaved = jest.fn(async (_days: number) => detail);
  const triggerCollection = jest.fn(async () => {});
  const service: RouterService = {
    getSummary,
    getSeries,
    getTimeSaved,
    triggerCollection,
  };
  return { service, getSummary, getSeries, getTimeSaved, triggerCollection };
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

  it('reads the summary for 28 days when no days are given', async () => {
    const { app, getSummary } = await appWith();

    const response = await request(app).get('/summary');

    expect(getSummary).toHaveBeenCalledWith(28);
    expect(response.status).toBe(200);
    expect(response.body).toEqual(JSON.parse(JSON.stringify(summary)));
  });

  it('passes the requested number of days to the service', async () => {
    const { app, getSummary, getTimeSaved, getSeries } = await appWith();

    await request(app).get('/summary?days=7');
    await request(app).get('/time-saved?days=14');
    await request(app).get('/measures/requests/series?days=3');

    expect(getSummary).toHaveBeenCalledWith(7);
    expect(getTimeSaved).toHaveBeenCalledWith(14);
    expect(getSeries).toHaveBeenCalledWith('requests', 3);
  });

  it.each(['0', '367', '-3', '1.5', 'abc', ''])(
    'rejects days=%p with a 400 before reading anything',
    async days => {
      const { app, getSummary } = await appWith();

      const response = await request(app).get(`/summary?days=${days}`);

      expect(response.status).toBe(400);
      expect(getSummary).not.toHaveBeenCalled();
    },
  );

  it('starts a collection and answers 202', async () => {
    const { app, triggerCollection } = await appWith();

    const response = await request(app).post('/collect');

    expect(response.status).toBe(202);
    expect(triggerCollection).toHaveBeenCalledTimes(1);
  });

  it('refuses requests without credentials', async () => {
    const { app, getSummary, triggerCollection } = await appWith();

    const read = await request(app)
      .get('/summary')
      .set('Authorization', mockCredentials.none.header());
    const collect = await request(app)
      .post('/collect')
      .set('Authorization', mockCredentials.none.header());

    expect(read.status).toBe(401);
    expect(collect.status).toBe(401);
    expect(getSummary).not.toHaveBeenCalled();
    expect(triggerCollection).not.toHaveBeenCalled();
  });

  it('refuses a user the read permission is denied, on every route', async () => {
    const { app, getSummary, getTimeSaved, triggerCollection } = await appWith(
      AuthorizeResult.DENY,
    );

    expect((await request(app).get('/summary')).status).toBe(403);
    expect((await request(app).get('/time-saved')).status).toBe(403);
    expect((await request(app).post('/collect')).status).toBe(403);
    expect(getSummary).not.toHaveBeenCalled();
    expect(getTimeSaved).not.toHaveBeenCalled();
    expect(triggerCollection).not.toHaveBeenCalled();
  });
});
