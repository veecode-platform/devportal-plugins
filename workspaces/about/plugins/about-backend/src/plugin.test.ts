import { mockServices, startTestBackend } from '@backstage/backend-test-utils';
import aboutPlugin from './index';

const startedLogs = async (about?: object) => {
  const logger = mockServices.logger.mock();
  await startTestBackend({
    features: [
      aboutPlugin,
      logger.factory,
      mockServices.rootConfig.factory({ data: { about } as any }),
    ],
  });
  return logger.info.mock.calls.map(([message]) => message);
};

describe('aboutPlugin', () => {
  it('logs that the version check is off without about.latestVersionUrl', async () => {
    expect(await startedLogs()).toContain(
      'The version check of the About page is off: about.latestVersionUrl is not set',
    );
  });

  it('logs nothing about the version check with about.latestVersionUrl', async () => {
    const logs = await startedLogs({
      latestVersionUrl: 'https://versions.example.com/portal.json',
    });
    expect(logs.filter(log => log.includes('version check'))).toEqual([]);
  });
});
