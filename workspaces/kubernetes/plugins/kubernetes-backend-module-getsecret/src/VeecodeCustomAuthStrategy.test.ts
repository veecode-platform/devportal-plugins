import { webcrypto } from 'crypto';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'fs';
import { IncomingMessage } from 'http';
import https from 'https';
import { AddressInfo } from 'net';
import { tmpdir } from 'os';
import { join } from 'path';
import { TLSSocket } from 'tls';
import { inspect } from 'util';
import { mockServices } from '@backstage/backend-test-utils';
import { KubeConfig } from '@kubernetes/client-node';
import * as x509 from '@peculiar/x509';
import { VeecodeCustomAuthStrategy } from './VeecodeCustomAuthStrategy';

const cluster = (authMetadata: Record<string, string>) => ({
  name: 'c1',
  url: 'https://cluster.example.com',
  authMetadata,
});

const secretCluster = cluster({ source: 'secret', secretName: 'example' });

const crypto = webcrypto as Crypto;
const signingAlgorithm = {
  name: 'ECDSA',
  namedCurve: 'P-256',
  hash: 'SHA-256',
};

const generateKeys = () =>
  crypto.subtle.generateKey(signingAlgorithm, true, ['sign', 'verify']);

const toPem = async ({ privateKey }: CryptoKeyPair) =>
  x509.PemConverter.encode(
    await crypto.subtle.exportKey('pkcs8', privateKey),
    'PRIVATE KEY',
  );

async function createAuthority(name: string) {
  const keys = await generateKeys();
  const root = await x509.X509CertificateGenerator.createSelfSigned(
    {
      name: `CN=${name}`,
      keys,
      signingAlgorithm,
      extensions: [new x509.BasicConstraintsExtension(true, undefined, true)],
    },
    crypto,
  );
  return {
    pem: root.toString('pem'),
    async issue(commonName: string, dnsName: string) {
      const leafKeys = await generateKeys();
      const leaf = await x509.X509CertificateGenerator.create(
        {
          subject: `CN=${commonName}`,
          issuer: root.subject,
          publicKey: leafKeys.publicKey,
          signingKey: keys.privateKey,
          signingAlgorithm,
          extensions: [
            new x509.SubjectAlternativeNameExtension([
              { type: 'dns', value: dnsName },
              { type: 'ip', value: '127.0.0.1' },
            ]),
          ],
        },
        crypto,
      );
      return { cert: leaf.toString('pem'), key: await toPem(leafKeys) };
    },
  };
}

const base64 = (value: string) => Buffer.from(value).toString('base64');

describe('VeecodeCustomAuthStrategy', () => {
  const logger = mockServices.logger.mock();
  const logged = () =>
    inspect(
      [logger.debug, logger.info, logger.warn, logger.error].flatMap(
        method => method.mock.calls,
      ),
      { depth: null, maxArrayLength: null, maxStringLength: null },
    );

  afterEach(() => {
    delete process.env.K1_TEST_TOKEN;
    jest.clearAllMocks();
  });

  it('reads the token from an environment variable', async () => {
    process.env.K1_TEST_TOKEN = 'abc';
    const s = new VeecodeCustomAuthStrategy(logger, false);
    await expect(
      s.getCredential(cluster({ source: 'env', secretName: 'K1_TEST_TOKEN' })),
    ).resolves.toEqual({ type: 'bearer token', token: 'abc' });
  });

  it('logs the name of the cluster and none of its credentials', async () => {
    process.env.K1_TEST_TOKEN = 'env-token';
    const s = new VeecodeCustomAuthStrategy(logger, false);
    await s.getCredential(
      cluster({
        serviceAccountToken: 'cluster-token',
        source: 'env',
        secretName: 'K1_TEST_TOKEN',
      }),
    );
    expect(logged()).toContain('c1');
    expect(logged()).not.toContain('cluster-token');
    expect(logged()).not.toContain('env-token');
  });

  describe('with a Kubernetes API that serves the secret', () => {
    const originalEnv = process.env;
    let directory: string;
    let authority: Awaited<ReturnType<typeof createAuthority>>;
    let client: { cert: string; key: string };
    let api: { cert: string; key: string };
    let server: https.Server;
    let port: number;
    let respond: () => { status: number; body: string };
    let requests: { path?: string; authorization?: string; client?: string }[];

    const useKubeconfig = (content: string) => {
      const file = join(directory, 'config.yaml');
      writeFileSync(file, content);
      process.env.KUBECONFIG = file;
    };

    const kubeconfig = (options?: {
      token?: string;
      server?: string;
      cluster?: Record<string, unknown>;
    }) =>
      JSON.stringify({
        clusters: [
          {
            name: 'api',
            cluster: {
              server: options?.server ?? `https://localhost:${port}`,
              ...(options?.cluster ?? {
                'certificate-authority-data': base64(authority.pem),
              }),
            },
          },
        ],
        users: [
          {
            name: 'portal',
            user: {
              token: options?.token ?? 'kubeconfig-token',
              'client-certificate-data': base64(client.cert),
              'client-key-data': base64(client.key),
            },
          },
        ],
        contexts: [
          { name: 'current', context: { cluster: 'api', user: 'portal' } },
        ],
        'current-context': 'current',
      });

    const recordRequest = (req: IncomingMessage) => {
      const certificate = (req.socket as TLSSocket).getPeerCertificate();
      requests.push({
        path: req.url,
        authorization: req.headers.authorization,
        client: certificate.subject?.CN as string | undefined,
      });
    };

    beforeAll(async () => {
      authority = await createAuthority('example-authority');
      client = await authority.issue('portal', 'portal.example.com');
      api = await authority.issue('api', 'localhost');
      server = https.createServer(
        {
          ...api,
          ca: authority.pem,
          requestCert: true,
          rejectUnauthorized: false,
        },
        (req, res) => {
          recordRequest(req);
          const { status, body } = respond();
          res.writeHead(status, { 'content-type': 'application/json' });
          res.end(body);
        },
      );
      await new Promise<void>(resolve => {
        server.listen(0, '127.0.0.1', resolve);
      });
      port = (server.address() as AddressInfo).port;
    });

    afterAll(async () => {
      await new Promise(resolve => {
        server.close(resolve);
      });
    });

    beforeEach(() => {
      directory = mkdtempSync(join(tmpdir(), 'getsecret-'));
      process.env = { ...originalEnv };
      delete process.env.KUBERNETES_SERVICE_HOST;
      requests = [];
      respond = () => ({
        status: 200,
        body: JSON.stringify({ data: { token: base64('secret-token') } }),
      });
    });

    afterEach(() => {
      process.env = originalEnv;
      jest.restoreAllMocks();
      rmSync(directory, { recursive: true, force: true });
    });

    describe.each([
      ['the client library', false],
      ['raw HTTPS', true],
    ])('through %s', (_name, fetchSecretWithRawHttps) => {
      const getCredential = () =>
        new VeecodeCustomAuthStrategy(
          logger,
          fetchSecretWithRawHttps,
        ).getCredential(secretCluster);

      it('returns the token and logs no part of a credential', async () => {
        useKubeconfig(kubeconfig());
        await expect(getCredential()).resolves.toEqual({
          type: 'bearer token',
          token: 'secret-token',
        });

        const output = logged();
        expect(output).toContain('example');
        expect(output).not.toContain('secret-token');
        expect(output).not.toContain('kubeconfig-token');
        for (const pem of [authority.pem, client.cert, client.key]) {
          expect(output).not.toContain(pem.split('\n')[0]);
          expect(output).not.toContain(base64(pem).slice(0, 10));
          expect(output).not.toContain(base64(pem).slice(-10));
        }
      });

      it('sends the token and the client certificate of the kubeconfig', async () => {
        useKubeconfig(kubeconfig());
        await getCredential();
        expect(requests).toEqual([
          {
            path: '/api/v1/namespaces/default/secrets/example',
            authorization: 'Bearer kubeconfig-token',
            client: 'portal',
          },
        ]);
      });

      it('sends the token of the pod inside a cluster', async () => {
        const mount = join(directory, 'var/run/secrets/kubernetes.io');
        mkdirSync(join(mount, 'serviceaccount'), { recursive: true });
        writeFileSync(join(mount, 'serviceaccount/token'), 'pod-token');
        writeFileSync(join(mount, 'serviceaccount/ca.crt'), authority.pem);
        const { loadFromCluster } = KubeConfig.prototype;
        jest
          .spyOn(KubeConfig.prototype, 'loadFromCluster')
          .mockImplementation(function load(this: KubeConfig) {
            loadFromCluster.call(this, directory);
          });
        process.env.KUBERNETES_SERVICE_HOST = '127.0.0.1';
        process.env.KUBERNETES_SERVICE_PORT = String(port);

        await expect(getCredential()).resolves.toEqual({
          type: 'bearer token',
          token: 'secret-token',
        });
        expect(requests).toEqual([
          expect.objectContaining({ authorization: 'Bearer pod-token' }),
        ]);
        expect(logged()).not.toContain('pod-token');
      });

      it('sends no request to a server whose certificate has another authority', async () => {
        const other = await createAuthority('other-authority');
        useKubeconfig(
          kubeconfig({
            cluster: { 'certificate-authority-data': base64(other.pem) },
          }),
        );
        await expect(getCredential()).rejects.toThrow(/certificate/);
        expect(requests).toEqual([]);
      });

      it('verifies the server name, or tls-server-name when it is set', async () => {
        const ca = { 'certificate-authority-data': base64(authority.pem) };
        const name = { 'tls-server-name': 'api.example.com' };
        useKubeconfig(kubeconfig({ cluster: { ...ca, ...name } }));
        await expect(getCredential()).rejects.toThrow('api.example.com');
        expect(requests).toEqual([]);

        name['tls-server-name'] = 'localhost';
        useKubeconfig(kubeconfig({ cluster: { ...ca, ...name } }));
        await getCredential();
        expect(requests).toHaveLength(1);
      });

      it('keeps the path of the server address', async () => {
        useKubeconfig(
          kubeconfig({ server: `https://localhost:${port}/clusters/c1/` }),
        );
        await getCredential();
        expect(requests[0].path).toBe(
          '/clusters/c1/api/v1/namespaces/default/secrets/example',
        );
      });

      it('accepts any certificate with insecure-skip-tls-verify', async () => {
        useKubeconfig(
          kubeconfig({ cluster: { 'insecure-skip-tls-verify': true } }),
        );
        await getCredential();
        expect(requests).toHaveLength(1);
      });

      it('reports a refused request with the status and the message of the API', async () => {
        useKubeconfig(kubeconfig());
        respond = () => ({
          status: 403,
          body: JSON.stringify({
            kind: 'Status',
            message: 'secrets "example" is forbidden',
            details: { request: 'Bearer kubeconfig-token' },
          }),
        });

        await expect(getCredential()).rejects.toThrow(
          /^Failed to fetch Kubernetes secret example\/default: HTTP 403: secrets "example" is forbidden$/,
        );
        expect(logged()).toContain('HTTP 403: secrets "example" is forbidden');
        expect(logged()).not.toContain('kubeconfig-token');
      });

      it('names the missing field of a secret', async () => {
        useKubeconfig(kubeconfig());
        respond = () => ({
          status: 200,
          body: JSON.stringify({ data: { password: base64('secret-token') } }),
        });

        await expect(getCredential()).rejects.toThrow(
          "Secret example/default missing field 'token'. Available: password",
        );
        expect(logged()).not.toContain(base64('secret-token'));
      });

      it('reports a kubeconfig that has no cluster', async () => {
        useKubeconfig('{}');
        await expect(getCredential()).rejects.toThrow(
          'not found in kubeconfig',
        );
      });

      it('does not quote a kubeconfig token that is not a valid header', async () => {
        useKubeconfig(kubeconfig({ token: 'kubeconfig-token\n' }));
        const error = await getCredential().catch(e => e);
        expect(error).toBeInstanceOf(Error);
        expect(inspect(error)).not.toContain('kubeconfig-token');
        expect(logged()).not.toContain('kubeconfig-token');
      });

      it.each([
        ['response', () => kubeconfig(), 'secret-token'],
        ['kubeconfig', () => 'token: kubeconfig-token: x', 'kubeconfig-token'],
      ])(
        'does not quote a %s that cannot be parsed',
        async (_subject, content, credential) => {
          useKubeconfig(content());
          respond = () => ({ status: 200, body: 'secret-token' });

          const error = await getCredential().catch(e => e);
          expect(error).toBeInstanceOf(Error);
          expect(error.message).toContain(
            'Failed to fetch Kubernetes secret example/default',
          );
          expect(inspect(error)).not.toContain(credential);
          expect(logged()).not.toContain(credential);
        },
      );
    });

    describe('through raw HTTPS', () => {
      const getCredential = () =>
        new VeecodeCustomAuthStrategy(logger, true).getCredential(
          secretCluster,
        );

      it('names the kubeconfig fields when the certificate is refused', async () => {
        useKubeconfig(kubeconfig({ cluster: {} }));
        await expect(getCredential()).rejects.toThrow();
        expect(logged()).toMatch(
          /certificate-authority.*tls-server-name.*insecure-skip-tls-verify/,
        );
      });

      it('trusts an authority of the kubeconfig that is not a root', async () => {
        useKubeconfig(
          kubeconfig({
            cluster: { 'certificate-authority-data': base64(api.cert) },
          }),
        );
        await getCredential();
        expect(requests).toHaveLength(1);
      });

      it('leaves the query and the fragment of the server address out', async () => {
        useKubeconfig(
          kubeconfig({ server: `https://localhost:${port}/clusters/c1?x=1#y` }),
        );
        await getCredential();
        expect(requests[0].path).toBe(
          '/clusters/c1/api/v1/namespaces/default/secrets/example',
        );
      });

      it('reads 0.0.0.0 as localhost', async () => {
        useKubeconfig(kubeconfig({ server: `https://0.0.0.0:${port}` }));
        await getCredential();
        expect(requests).toHaveLength(1);
      });
    });
  });

  it('reads the token from the file named by secretName', async () => {
    const directory = mkdtempSync(join(tmpdir(), 'getsecret-'));
    const file = join(directory, 'token');
    writeFileSync(file, 'abc\n');
    const s = new VeecodeCustomAuthStrategy(logger, false);
    await expect(
      s.getCredential(cluster({ source: 'file', secretName: file })),
    ).resolves.toEqual({ type: 'bearer token', token: 'abc' });
    rmSync(directory, { recursive: true, force: true });
  });
});
