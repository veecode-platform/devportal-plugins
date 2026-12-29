import {
  mockCredentials,
  mockServices,
  startTestBackend,
} from '@backstage/backend-test-utils';
import { PermissionsService } from '@backstage/backend-plugin-api';
import { AuthorizeResult } from '@backstage/plugin-permission-common';
import express from 'express';
import os from 'os';
import request from 'supertest';
import aboutPlugin from '../index';
import { createRouter } from './router';

const NOT_ALLOWED = 'Not reported: requires the permission about.host.read';
const NOT_CHECKED =
  'Not reported: the permission about.host.read could not be checked';

const startWith = async (authorize?: PermissionsService['authorize']) => {
  const permissions = mockServices.permissions.mock(
    authorize ? { authorize } : undefined,
  );
  const logger = mockServices.logger.mock();
  const { server } = await startTestBackend({
    features: [
      aboutPlugin,
      logger.factory,
      ...(authorize ? [permissions.factory] : []),
    ],
  });
  return { server, permissions, logger };
};

const expectNoHostDetails = (body: Record<string, string>, reason: string) => {
  expect(body).toMatchObject({
    operatingSystem: reason,
    resourceUtilization: reason,
    nodeJsVersion: process.version,
  });
  expect(body.backstageVersion).toEqual(expect.any(String));
  expect(body.devportalVersion).toEqual(expect.any(String));
  expect(JSON.stringify(body)).not.toContain(os.hostname());
};

describe('GET /info', () => {
  it('reports the host to a user with about.host.read', async () => {
    const { server, permissions } = await startWith(async () => [
      { result: AuthorizeResult.ALLOW },
    ]);

    const { status, body } = await request(server).get('/api/about/info');

    expect(status).toBe(200);
    expect(body.operatingSystem).toContain(os.hostname());
    expect(body.resourceUtilization).toContain('Memory: ');
    expect(body.nodeJsVersion).toBe(process.version);
    expect(permissions.authorize).toHaveBeenCalledWith(
      [
        {
          permission: expect.objectContaining({
            name: 'about.host.read',
            attributes: { action: 'read' },
          }),
        },
      ],
      { credentials: mockCredentials.user() },
    );
  });

  it('reports only the versions to a user without about.host.read', async () => {
    const { server } = await startWith(async () => [
      { result: AuthorizeResult.DENY },
    ]);

    const { status, body } = await request(server).get('/api/about/info');

    expect(status).toBe(200);
    expectNoHostDetails(body, NOT_ALLOWED);
  });

  it('reports the host when the permission framework is off', async () => {
    const { server } = await startWith();

    const { status, body } = await request(server).get('/api/about/info');

    expect(status).toBe(200);
    expect(body.operatingSystem).toContain(os.hostname());
    expect(body.resourceUtilization).toContain('Memory: ');
  });

  it.each([
    ['fails', async () => Promise.reject(new Error('unavailable'))],
    ['does not answer', async () => new Promise<never>(() => {})],
  ])(
    'reports only the versions when the permission check %s',
    async (_, authorize) => {
      const { server, logger } = await startWith(authorize);

      const { status, body } = await request(server)
        .get('/api/about/info')
        .timeout(4000);

      expect(status).toBe(200);
      expectNoHostDetails(body, NOT_CHECKED);
      expect(logger.warn).toHaveBeenCalledWith(
        expect.stringContaining('about.host.read'),
      );
    },
  );

  it('reports only the versions from a router without the permission service', async () => {
    const app = express().use(await createRouter());

    const { status, body } = await request(app).get('/info');

    expect(status).toBe(200);
    expectNoHostDetails(body, NOT_ALLOWED);
  });
});

describe('GET /.well-known/backstage/permissions/metadata', () => {
  it('lists about.host.read', async () => {
    const { server } = await startWith();

    const { body } = await request(server).get(
      '/api/about/.well-known/backstage/permissions/metadata',
    );

    expect(body.permissions).toEqual([
      expect.objectContaining({
        name: 'about.host.read',
        attributes: { action: 'read' },
      }),
    ]);
  });
});
