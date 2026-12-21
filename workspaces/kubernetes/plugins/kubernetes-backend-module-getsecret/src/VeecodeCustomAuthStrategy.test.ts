import { mkdtempSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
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
    const s = new VeecodeCustomAuthStrategy(logger, false);
    await expect(
      s.getCredential(cluster({ source: 'env', secretName: 'K1_TEST_TOKEN' })),
    ).resolves.toEqual({ type: 'bearer token', token: 'abc' });
  });

  it('reads the token from the file named by secretName', async () => {
    const file = join(mkdtempSync(join(tmpdir(), 'getsecret-')), 'token');
    writeFileSync(file, 'abc\n');
    const s = new VeecodeCustomAuthStrategy(logger, false);
    await expect(
      s.getCredential(cluster({ source: 'file', secretName: file })),
    ).resolves.toEqual({ type: 'bearer token', token: 'abc' });
  });
});
