import { ChildProcess, fork } from 'child_process';
import { once } from 'events';
import { mkdtempSync, rmSync, writeFileSync } from 'fs';
import http, { RequestListener } from 'http';
import https from 'https';
import { AddressInfo } from 'net';
import { tmpdir } from 'os';
import { join } from 'path';
import { createAuthority } from './__testUtils__/createAuthority';

const listen = async (server: http.Server | https.Server) => {
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  return (server.address() as AddressInfo).port;
};

// The backend reads the entity again in the catalog
const entities = ['env', 'file', 'secret', 'unknown', 'none'].map(cluster => ({
  apiVersion: 'backstage.io/v1alpha1',
  kind: 'Component',
  metadata: {
    name: cluster,
    namespace: 'default',
    annotations: { 'backstage.io/kubernetes-cluster': cluster },
  },
}));

describe.each([true, false])(
  'requests of a portal in a cluster, with enableEnhancedCatalogSupplier: %s',
  enableEnhancedCatalogSupplier => {
    let directory: string;
    let ownApi: https.Server;
    let otherApi: http.Server;
    let portal: ChildProcess;
    let kubernetes: string;
    let requests: { server: string; authorization?: string; path?: string }[];

    const answerAs =
      (server: string): RequestListener =>
      (req, res) => {
        const path = req.url?.split('?')[0];
        requests.push({
          server,
          authorization: req.headers.authorization,
          path,
        });
        const token = Buffer.from('from-secret').toString('base64');
        res.setHeader('Content-Type', 'application/json');
        res.end(
          JSON.stringify(
            path?.includes('/secrets/')
              ? { data: { token } }
              : { kind: 'PodList', items: [] },
          ),
        );
      };

    beforeAll(async () => {
      directory = mkdtempSync(join(tmpdir(), 'pod-'));
      const authority = await createAuthority('own-authority');
      writeFileSync(join(directory, 'ca.crt'), authority.pem);
      writeFileSync(join(directory, 'token'), 'pod-token');
      writeFileSync(join(directory, 'other-token'), 'from-file');

      ownApi = https.createServer(
        await authority.issue('own-cluster', 'localhost'),
        answerAs('own'),
      );
      otherApi = http.createServer(answerAs('other'));
      const url = `http://127.0.0.1:${await listen(otherApi)}`;

      const tokenSources = {
        env: { source: 'env', secretName: 'OTHER_TOKEN' },
        file: { source: 'file', secretName: join(directory, 'other-token') },
        secret: { source: 'secret', secretName: 'other-token' },
        unknown: { source: 'unknown', secretName: 'other-token' },
        none: undefined,
      };
      portal = fork(join(__dirname, '__testUtils__/portalInCluster.ts'), {
        execArgv: [
          '--require',
          require.resolve('@backstage/cli/config/nodeTransform.cjs'),
        ],
        env: {
          ...process.env,
          KUBERNETES_SERVICE_HOST: '127.0.0.1',
          KUBERNETES_SERVICE_PORT: String(await listen(ownApi)),
          OTHER_TOKEN: 'from-env',
        },
        stdio: ['ignore', 'ignore', 'inherit', 'ipc'],
      });
      portal.send({
        directory,
        entities,
        data: {
          kubernetes: {
            objectTypes: ['pods'],
            serviceLocatorMethod: { type: 'singleTenant' },
            clusterLocatorMethods: [
              {
                type: 'config',
                clusters: Object.entries(tokenSources).map(
                  ([name, authMetadata]) => ({
                    name,
                    url,
                    authProvider: 'serviceAccount',
                    ...(authMetadata && { authMetadata }),
                  }),
                ),
              },
            ],
          },
          veecode: { kubernetes: { enableEnhancedCatalogSupplier } },
        },
      });
      // The transform of the Backstage CLI sends messages of its own
      const port = await new Promise<number>(resolve => {
        portal.on('message', (message: { port?: number }) => {
          if (message.port) resolve(message.port);
        });
      });
      kubernetes = `http://localhost:${port}/api/kubernetes`;
    }, 60_000);

    beforeEach(() => {
      requests = [];
    });

    afterAll(() => {
      portal?.kill();
      for (const server of [ownApi, otherApi]) {
        server?.close();
        server?.closeAllConnections();
      }
      rmSync(directory, { recursive: true });
    });

    const readEntityTab = (cluster: string) =>
      fetch(`${kubernetes}/services/example`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          entity: entities.find(({ metadata }) => metadata.name === cluster),
        }),
      });

    const useProxy = (cluster: string) =>
      fetch(`${kubernetes}/proxy/api/v1/pods`, {
        headers: { 'Backstage-Kubernetes-Cluster': cluster },
      });

    describe.each([
      ['entity tab', readEntityTab],
      ['proxy', useProxy],
    ])('%s', (_, request) => {
      it.each([
        ['env', 'other', 'from-env'],
        ['file', 'other', 'from-file'],
        ['secret', 'other', 'from-secret'],
        ['unknown', 'own', 'pod-token'],
        ['none', 'own', 'pod-token'],
      ])(
        'token source %s: calls the %s cluster with the token %s',
        async (cluster, server, token) => {
          const response = await request(cluster);

          expect(
            requests.filter(({ path }) => !path?.includes('/secrets/')),
          ).toEqual([
            { server, authorization: `Bearer ${token}`, path: '/api/v1/pods' },
          ]);
          expect(response.status).toBe(200);
        },
      );
    });

    it('lists each cluster with its name and provider only', async () => {
      const response = await fetch(`${kubernetes}/clusters`);

      await expect(response.json()).resolves.toEqual({
        items: ['env', 'file', 'secret', 'unknown', 'none'].map(name => ({
          name,
          authProvider: 'serviceAccount',
        })),
      });
    });
  },
);
