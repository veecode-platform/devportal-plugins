import { ConfigReader } from '@backstage/config';
import { createMockActionContext } from '@backstage/plugin-scaffolder-node-test-utils';
import { exec } from 'child_process';
import { createDeckGenerateAction } from './deckGenerate';
import { createDeckPingAction } from './deckPing';
import { createDeckSyncAction } from './deckSync';

type ExecCallback = (
  error: Error | null,
  result?: { stdout: string; stderr: string },
) => void;

jest.mock('child_process', () => ({
  ...jest.requireActual('child_process'),
  exec: jest.fn(),
}));

const execMock = exec as unknown as jest.Mock;

/** Runs an action's handler with only the given input: the handler fills in the defaults. */
async function run(
  createAction: (options: { config: ConfigReader }) => {
    handler: (ctx: any) => Promise<void>;
  },
  input: Record<string, unknown>,
  config = {},
) {
  const ctx = createMockActionContext({ input }) as any;
  const logged: string[] = [];
  for (const level of ['info', 'warn', 'error', 'debug'] as const) {
    jest
      .spyOn(ctx.logger, level)
      .mockImplementation((message: unknown) => logged.push(String(message)));
  }
  let error: Error | undefined;
  try {
    await createAction({ config: new ConfigReader(config) }).handler(ctx);
  } catch (e) {
    error = e as Error;
  }
  return {
    error,
    logged: logged.join('\n'),
    outputs: JSON.stringify(ctx.output.mock.calls),
    command: execMock.mock.calls[0]?.[0] as string | undefined,
  };
}

beforeEach(() => {
  execMock.mockReset();
  execMock.mockImplementation((command: string, callback: ExecCallback) => {
    callback(null, { stdout: `ran: ${command}`, stderr: '' });
  });
});

const generate = [
  'generate',
  createDeckGenerateAction,
  { openapiSpec: 'openapi: 3.0.0' },
] as const;
const sync = ['sync', createDeckSyncAction, {}] as const;
const ping = ['ping', createDeckPingAction, {}] as const;

describe.each([generate, sync, ping])(
  'deckFlags of %s',
  (_name, createAction, input) => {
    it.each(['--verbose 0\n--no-color', '--verbose 0\r--no-color'])(
      'refuses a line break in the middle (%j)',
      async deckFlags => {
        const { error } = await run(createAction, { ...input, deckFlags });
        expect(error?.message).toContain('deckFlags contains');
        expect(execMock).not.toHaveBeenCalled();
      },
    );

    it('ignores the line break that a YAML block leaves at the end', async () => {
      const { command } = await run(createAction, {
        ...input,
        deckFlags: '--verbose 0\n',
      });
      expect(command).toMatch(/ --verbose 0$/);
    });
  },
);

describe.each([sync, ping])('kongAddr of %s', (_name, createAction) => {
  it.each([
    'http://kong:8001\n--no-color',
    'http://kong:8001\r--no-color',
    'http://kong:8001 --no-color',
  ])('refuses white space in the middle (%j)', async kongAddr => {
    const { error } = await run(createAction, { kongAddr });
    expect(error?.message).toContain('kongAddr contains');
    expect(execMock).not.toHaveBeenCalled();
  });

  it('ignores white space around the address', async () => {
    const { error, command } = await run(createAction, {
      kongAddr: ' http://kong:8001\n',
      deckFlags: '--verbose 0',
    });
    expect(error).toBeUndefined();
    expect(command).toMatch(/ --kong-addr http:\/\/kong:8001 .*--verbose 0$/);
  });
});

describe.each([sync, ping])(
  'deckFlags of %s with a registered Kong instance',
  (_name, createAction) => {
    const config = {
      kong: { instances: [{ id: 'dev', apiBaseUrl: 'http://kong:8001' }] },
    };

    it.each([
      ['--kong-addr http://other:8001', '--kong-addr'],
      ['--verbose 0 --kong-addr=http://other:8001', '--kong-addr'],
      ['"--kong-addr" http://other:8001', '--kong-addr'],
      [`--kong-'addr'=http://other:8001`, '--kong-addr'],
      ['--kong\\-addr http://other:8001', '--kong-addr'],
      ['--headers X-Team:one', '--headers'],
      ['--kong-admin-token abc', '--kong-admin-token'],
      ['--config other.yaml', '--config'],
      ['--konnect-addr https://other', '--konnect-addr'],
      ['--konnect-token abc', '--konnect-token'],
      ['--kong-{addr,addr}=http://other:8001', 'braces'],
    ])('refuses %s', async (deckFlags, refused) => {
      const { error } = await run(
        createAction,
        { kongInstance: 'dev', deckFlags },
        config,
      );
      expect(error?.message).toContain(refused);
      expect(error?.message).toContain('kongInstance');
      expect(execMock).not.toHaveBeenCalled();
    });

    it('accepts every other option', async () => {
      const deckFlags =
        '--headers-timeout 5 --skip-workspace-crud --tls-skip-verify --workspace "team one"';
      const { error, command } = await run(
        createAction,
        { kongInstance: 'dev', deckFlags },
        config,
      );
      expect(error).toBeUndefined();
      expect(command).toContain(deckFlags);
    });

    it('accepts them when the template gives the address itself', async () => {
      const deckFlags = '--headers X-Team:one --config other.yaml';
      const { error, command } = await run(
        createAction,
        { kongAddr: 'http://kong:8001', deckFlags },
        config,
      );
      expect(error).toBeUndefined();
      expect(command).toContain(deckFlags);
    });
  },
);
