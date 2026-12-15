import { startTestBackend } from '@backstage/backend-test-utils';
import request from 'supertest';
import { platformValuePlugin } from './plugin';

describe('platform-value health', () => {
  it('answers without credentials', async () => {
    const { server } = await startTestBackend({
      features: [platformValuePlugin],
    });

    const response = await request(server).get('/api/platform-value/health');

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ status: 'ok' });
  });
});
