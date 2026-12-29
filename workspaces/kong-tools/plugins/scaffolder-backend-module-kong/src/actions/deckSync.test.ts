import { createMockActionContext } from '@backstage/plugin-scaffolder-node-test-utils';
import { exec } from 'child_process';
import { mkdtempSync, rmSync, symlinkSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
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
  ...jest.requireActual('child_process'),
  exec: jest.fn((cmd: string, cb: (e: Error | null, r: { stdout: string; stderr: string }) => void) =>
    cb(null, { stdout: `ran: ${cmd}`, stderr: '' }),
  ),
}));

describe('deck sync input validation', () => {
  const execMock = exec as unknown as jest.Mock;
  let workspacePath: string;
  // the handler fills the defaults itself, so a partial input is enough here
  const context = (input: Record<string, string>) =>
    createMockActionContext({ input, workspacePath }) as any;
  const config = new ConfigReader({
    kong: { instances: [{ id: 'default', apiBaseUrl: 'http://kong:8001' }] },
  });
  const run = (input: Record<string, string>) =>
    createDeckSyncAction({ config }).handler(context(input));

  beforeEach(() => {
    execMock.mockClear();
    workspacePath = mkdtempSync(join(tmpdir(), 'deck-sync-'));
  });
  afterEach(() => rmSync(workspacePath, { recursive: true }));

  it('runs the default command against the configured instance', async () => {
    await run({ kongInstance: 'default', kongConfigPath: 'kong.yaml', deckTag: 'team-x' });
    expect(execMock.mock.calls[0][0]).toBe(
      `deck gateway sync ${workspacePath}/kong.yaml --kong-addr http://kong:8001  --select-tag team-x`,
    );
  });

  it('refuses a deckCommand that is not allowed and names the setting', async () => {
    await expect(run({ deckCommand: 'deck gateway apply' })).rejects.toThrow(
      'scaffolder.actions.veecode.kong.deck.allowedSyncCommands',
    );
    expect(execMock).not.toHaveBeenCalled();
  });

  it('accepts a deckCommand listed in config', async () => {
    const custom = new ConfigReader({
      scaffolder: { actions: { veecode: { kong: { deck: { allowedSyncCommands: ['deck gateway diff'] } } } } },
    });
    await createDeckSyncAction({ config: custom }).handler(context({ deckCommand: 'deck gateway diff' }));
    expect(execMock.mock.calls[0][0]).toContain(`deck gateway diff ${workspacePath}/kong.yaml`);
  });

  it.each(['kong/kong.yaml', '/kong/kong.yaml', './kong/../kong/kong.yaml'])(
    'reads kongConfigPath %s from the workspace',
    async kongConfigPath => {
      await run({ kongConfigPath });
      expect(execMock.mock.calls[0][0]).toContain(`deck gateway sync ${workspacePath}/kong/kong.yaml `);
    },
  );

  it.each([
    ['kong;.yaml', 'forbidden characters'],
    ['kong.yaml other.yaml', 'forbidden characters'],
    ['kong.yaml\nother.yaml', 'forbidden characters'],
    ['$HOME/kong.yaml', 'forbidden characters'],
    ['kong/*.yaml', 'forbidden characters'],
    ['{kong,other}.yaml', 'forbidden characters'],
    ['../outside.yaml', 'outside'],
    ['/../outside.yaml', 'outside'],
    ['link/outside.yaml', 'outside'],
  ])('refuses kongConfigPath %j', async (kongConfigPath, message) => {
    symlinkSync(tmpdir(), join(workspacePath, 'link'));
    await expect(run({ kongConfigPath })).rejects.toThrow(message);
    expect(execMock).not.toHaveBeenCalled();
  });
});
