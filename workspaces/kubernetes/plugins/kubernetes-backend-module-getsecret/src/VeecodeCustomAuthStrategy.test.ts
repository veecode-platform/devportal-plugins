import { mockServices } from '@backstage/backend-test-utils';
import { VeecodeCustomAuthStrategy } from './VeecodeCustomAuthStrategy';

const cluster = (authMetadata: Record<string, string>) => ({
  name: 'c1',
  url: 'https://cluster.example.com',
  authMetadata,
});

describe('VeecodeCustomAuthStrategy', () => {
  const logger = mockServices.logger.mock();

  afterEach(() => {
    delete process.env.K1_TEST_TOKEN;
  });

  it('reads the token from an environment variable', async () => {
    process.env.K1_TEST_TOKEN = 'abc';
    const s = new VeecodeCustomAuthStrategy(logger, false, true);
    await expect(
      s.getCredential(cluster({ source: 'env', secretName: 'K1_TEST_TOKEN' })),
    ).resolves.toEqual({ type: 'bearer token', token: 'abc' });
  });

  it('strict (veecodeauth): refuses a cluster without secretName instead of using the pod token', async () => {
    const s = new VeecodeCustomAuthStrategy(logger, false, true);
    await expect(s.getCredential(cluster({}))).rejects.toThrow(
      /veecodeauth provider but has no secretName/,
    );
  });

  it('strict (veecodeauth): ignores catalog annotations outside kubernetes.io, which the locator drops anyway', async () => {
    const s = new VeecodeCustomAuthStrategy(logger, false, true);
    await expect(
      s.getCredential(cluster({ 'kubernetes.io/auth-provider': 'veecodeauth' })),
    ).rejects.toThrow(/no secretName/);
  });

  it('strict (veecodeauth): refuses an unsupported source', async () => {
    const s = new VeecodeCustomAuthStrategy(logger, false, true);
    await expect(
      s.getCredential(cluster({ secretName: 'x', source: 'vault' })),
    ).rejects.toThrow(/unsupported source 'vault'/);
  });
});
