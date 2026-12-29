import { webcrypto } from 'crypto';
import { mkdtempSync, rmSync, writeFileSync } from 'fs';
import https from 'https';
import { AddressInfo } from 'net';
import { tmpdir } from 'os';
import { join } from 'path';
import { inspect } from 'util';
import { mockServices } from '@backstage/backend-test-utils';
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
    let server: https.Server;
    let respond: () => { status: number; body: string };

    const useKubeconfig = (content: string) => {
      const file = join(directory, 'config.yaml');
      writeFileSync(file, content);
      process.env.KUBECONFIG = file;
    };

    const kubeconfig = (options?: { token?: string }) =>
      JSON.stringify({
        clusters: [
          {
            name: 'api',
            cluster: {
              server: `https://localhost:${
                (server.address() as AddressInfo).port
              }`,
              'certificate-authority-data': base64(authority.pem),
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

    beforeAll(async () => {
      authority = await createAuthority('example-authority');
      client = await authority.issue('portal', 'portal.example.com');
      server = https.createServer(
        await authority.issue('api', 'localhost'),
        (_req, res) => {
          const { status, body } = respond();
          res.writeHead(status, { 'content-type': 'application/json' });
          res.end(body);
        },
      );
      await new Promise<void>(resolve => {
        server.listen(0, 'localhost', resolve);
      });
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
      respond = () => ({
        status: 200,
        body: JSON.stringify({ data: { token: base64('secret-token') } }),
      });
    });

    afterEach(() => {
      process.env = originalEnv;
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

    it('does not quote a kubeconfig token that is not a valid header', async () => {
      useKubeconfig(kubeconfig({ token: 'kubeconfig-token\n' }));

      const error = await new VeecodeCustomAuthStrategy(logger, false)
        .getCredential(secretCluster)
        .catch(e => e);
      expect(error).toBeInstanceOf(Error);
      expect(inspect(error)).not.toContain('kubeconfig-token');
      expect(logged()).not.toContain('kubeconfig-token');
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
