import { createMockActionContext } from '@backstage/plugin-scaffolder-node-test-utils';
import { exec } from 'child_process';
import { createDeckSyncAction } from './deckSync';
import { ConfigReader } from '@backstage/config';
import { resolveKongInstance } from './kongConfig';

describe('createDeckSyncAction', () => {
  const mockConfig = new ConfigReader({});

  it('should create an action with correct ID', () => {
    const action = createDeckSyncAction({ config: mockConfig });
    expect(action.id).toBe('veecode:kong:deck:sync');
  });

  it('should have the correct description', () => {
    const action = createDeckSyncAction({ config: mockConfig });
    expect(action.description).toBe('Syncs a Kong YAML configuration to Kong Gateway using deck');
  });

  it('should define required input schema', () => {
    const action = createDeckSyncAction({ config: mockConfig });
    expect(action.schema?.input).toBeDefined();
  });

  it('should define output schema', () => {
    const action = createDeckSyncAction({ config: mockConfig });
    expect(action.schema?.output).toBeDefined();
  });
});

describe('resolveKongInstance (sync context)', () => {
  it('should resolve a valid kong instance with kongAdmin auth', () => {
    const config = new ConfigReader({
      kong: {
        instances: [
          {
            id: 'development',
            apiBaseUrl: 'http://kong-admin:8001',
            workspace: 'default',
            auth: { kongAdmin: 'my-token' },
          },
        ],
      },
    });

    const result = resolveKongInstance(config, 'development');
    expect(result.kongAddr).toBe('http://kong-admin:8001/default');
    expect(result.headers).toBe('Kong-Admin-Token:my-token');
  });

  it('should resolve instance without workspace', () => {
    const config = new ConfigReader({
      kong: {
        instances: [
          {
            id: 'prod',
            apiBaseUrl: 'http://kong:8001',
            auth: { kongAdmin: 'token' },
          },
        ],
      },
    });

    const result = resolveKongInstance(config, 'prod');
    expect(result.kongAddr).toBe('http://kong:8001');
  });

  it('should resolve instance with custom auth', () => {
    const config = new ConfigReader({
      kong: {
        instances: [
          {
            id: 'custom',
            apiBaseUrl: 'http://kong:8001',
            auth: { custom: { header: 'X-Api-Key', value: 'secret' } },
          },
        ],
      },
    });

    const result = resolveKongInstance(config, 'custom');
    expect(result.headers).toBe('X-Api-Key:secret');
  });

  it('should throw for missing instance', () => {
    const config = new ConfigReader({
      kong: {
        instances: [
          { id: 'dev', apiBaseUrl: 'http://kong:8001' },
        ],
      },
    });

    expect(() => resolveKongInstance(config, 'missing')).toThrow(
      "Kong instance 'missing' not found in kong.instances config",
    );
  });

  it('should strip trailing slash from apiBaseUrl before appending workspace', () => {
    const config = new ConfigReader({
      kong: {
        instances: [
          {
            id: 'slashed',
            apiBaseUrl: 'http://kong:8001/',
            workspace: 'ws',
          },
        ],
      },
    });

    const result = resolveKongInstance(config, 'slashed');
    expect(result.kongAddr).toBe('http://kong:8001/ws');
  });
});

jest.mock('child_process', () => ({
  exec: jest.fn((cmd: string, cb: (e: Error | null, r: { stdout: string; stderr: string }) => void) =>
    cb(null, { stdout: `ran: ${cmd}`, stderr: '' }),
  ),
}));

describe('deck sync input validation', () => {
  const execMock = exec as unknown as jest.Mock;
  // the handler fills the defaults itself, so a partial input is enough here
  const context = (input: Record<string, string>) =>
    createMockActionContext({ input, workspacePath: '/tmp/k2-ws' }) as any;
  const config = new ConfigReader({
    kong: { instances: [{ id: 'default', apiBaseUrl: 'http://kong:8001' }] },
  });
  const run = (input: Record<string, string>) =>
    createDeckSyncAction({ config }).handler(context(input));

  beforeEach(() => execMock.mockClear());

  it('runs the default command against the configured instance', async () => {
    await run({ kongInstance: 'default', kongConfigPath: 'kong.yaml', deckTag: 'veecode-x' });
    expect(execMock.mock.calls[0][0]).toBe(
      'deck gateway sync /tmp/k2-ws/kong.yaml --kong-addr http://kong:8001  --select-tag veecode-x',
    );
  });

  it('refuses a deckCommand that is not allowed', async () => {
    await expect(run({ deckCommand: 'touch /tmp/pwned; deck gateway sync' })).rejects.toThrow(
      'Invalid deck command',
    );
    expect(execMock).not.toHaveBeenCalled();
  });

  it('accepts a deckCommand listed in config', async () => {
    const custom = new ConfigReader({
      scaffolder: { actions: { veecode: { kong: { deck: { allowedSyncCommands: ['deck gateway diff'] } } } } },
    });
    await createDeckSyncAction({ config: custom }).handler(context({ deckCommand: 'deck gateway diff' }));
    expect(execMock.mock.calls[0][0]).toMatch(/^deck gateway diff \/tmp\/k2-ws\/kong.yaml/);
  });

  it.each([
    ['kong.yaml; touch /tmp/pwned', 'forbidden characters'],
    ['$(id).yaml', 'forbidden characters'],
    ['/etc/passwd', 'must be relative'],
    ['../outside.yaml', 'within the workspace'],
  ])('refuses kongConfigPath %s', async (kongConfigPath, message) => {
    await expect(run({ kongConfigPath })).rejects.toThrow(message);
    expect(execMock).not.toHaveBeenCalled();
  });
});
