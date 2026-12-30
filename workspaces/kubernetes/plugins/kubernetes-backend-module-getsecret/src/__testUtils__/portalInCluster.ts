/*
 * Process of a portal that runs in a pod, with the real Kubernetes backend. A process of its own
 * is needed because the backend loads the Kubernetes client with import(), which Jest refuses.
 */
import fs from 'fs';
import {
  coreServices,
  createServiceFactory,
} from '@backstage/backend-plugin-api';

const podFiles = '/var/run/secrets/kubernetes.io/serviceaccount/';

/** Serves the files that Kubernetes mounts in a pod from a directory. */
function mountPodFiles(directory: string) {
  for (const method of ['existsSync', 'readFileSync'] as const) {
    const original = fs[method] as (...args: unknown[]) => unknown;
    (fs as any)[method] = (path: unknown, ...rest: unknown[]) =>
      original(
        typeof path === 'string' ? path.replace(podFiles, directory) : path,
        ...rest,
      );
  }
}

process.once('message', async (options: { directory: string; entities: any[]; data: any }) => {
  mountPodFiles(`${options.directory}/`);
  // Loaded after the files are in place, because fs-extra copies the functions of fs
  const { mockCredentials, mockServices, startTestBackend } = await import(
    '@backstage/backend-test-utils'
  );
  const { catalogServiceMock } = await import(
    '@backstage/plugin-catalog-node/testUtils'
  );
  // Unlike the real service, the mock reads the header again after the proxy replaced it
  const httpAuth = createServiceFactory({
    service: coreServices.httpAuth,
    deps: {},
    factory: () => ({
      credentials: async () => mockCredentials.user() as any,
      issueUserCookie: async () => ({ expiresAt: new Date() }),
    }),
  });
  const backend = await startTestBackend({
    features: [
      import('@backstage/plugin-kubernetes-backend'),
      import('../module'),
      httpAuth,
      catalogServiceMock.factory({ entities: options.entities }),
      mockServices.rootConfig.factory({ data: options.data }),
    ],
  });
  process.send!({ port: backend.server.port() });
});
