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

describe('credentials', () => {
  const env = { ...process.env };
  afterEach(() => {
    process.env = { ...env };
  });

  /** deck repeats the command and, with --verbose, the headers it sends. */
  const echo = (command: string, headers: string) =>
    `${command}\nGET http://kong:8001/ ${headers}`;

  const instance = (auth: object, apiBaseUrl = 'http://kong:8001') => ({
    kong: { instances: [{ id: 'dev', apiBaseUrl, auth }] },
  });

  const cases: Array<[string, string[], object, object, string]> = [
    [
      'the admin token of the instance',
      ['sample-value'],
      { kongInstance: 'dev' },
      instance({ kongAdmin: 'sample-value' }),
      'Kong-Admin-Token: sample-value',
    ],
    [
      'the custom header value of the instance',
      ['sample-value'],
      { kongInstance: 'dev' },
      instance({ custom: { header: 'X-Key', value: 'Bearer sample-value' } }),
      'X-Key: Bearer sample-value',
    ],
    [
      'the password in the address of the instance',
      ['sample-value'],
      { kongInstance: 'dev' },
      instance({}, 'http://portal:sample-value@kong:8001'),
      '',
    ],
    [
      'the header values in deckFlags',
      ['sample-one', 'sample-two', 'sample-three'],
      {
        deckFlags: `--headers "X-Key:Bearer sample-one,X-Other:sample-two" --kong-admin-token='sample-three'`,
      },
      {},
      'X-Key: Bearer sample-one X-Other: sample-two Kong-Admin-Token: sample-three',
    ],
  ];

  describe.each([sync, ping])('%s', (_name, createAction) => {
    it.each(cases)(
      'keeps %s out of the logs, the output and the error',
      async (_case, credentials, input, config, headers) => {
        execMock.mockImplementationOnce((command: string, cb: ExecCallback) =>
          cb(null, {
            stdout: echo(command, headers),
            stderr: echo(command, headers),
          }),
        );
        const success = await run(createAction, { ...input }, config);
        execMock.mockImplementationOnce((command: string, cb: ExecCallback) =>
          cb(new Error(`Command failed: ${echo(command, headers)}`)),
        );
        const failure = await run(createAction, { ...input }, config);

        expect(success.error).toBeUndefined();
        expect(success.outputs).toContain('[redacted]');
        expect(failure.error?.message).toContain('[redacted]');
        for (const credential of credentials) {
          expect(success.command).toContain(credential);
          for (const { logged, outputs, error } of [success, failure]) {
            expect(logged).not.toContain(credential);
            expect(outputs).not.toContain(credential);
            expect(String(error)).not.toContain(credential);
          }
        }
      },
    );

    it('keeps the values of the DECK_* variables out of the output', async () => {
      process.env.DECK_HEADERS = 'X-Key:sample-one X-Other:sample-two';
      process.env.DECK_KONG_ADMIN_TOKEN = 'sample-three';
      process.env.DECK_KONNECT_TOKEN = 'sample-four';
      execMock.mockImplementationOnce((_command: string, cb: ExecCallback) =>
        cb(null, {
          stdout: 'sample-one sample-two sample-three sample-four',
          stderr: '',
        }),
      );
      const { logged, outputs } = await run(createAction, {});
      expect(logged).not.toContain('sample-');
      expect(outputs).toContain('[redacted] [redacted] [redacted] [redacted]');
    });
  });

  it('keeps the header values in deckFlags of generate out of the logs and the error', async () => {
    execMock.mockImplementationOnce((command: string, cb: ExecCallback) =>
      cb(new Error(`Command failed: ${command}`)),
    );
    const { command, logged, error } = await run(createDeckGenerateAction, {
      openapiSpec: 'openapi: 3.0.0',
      deckFlags: '--headers X-Key:sample-value',
    });
    expect(command).toContain('--headers X-Key:sample-value');
    expect(logged).toContain('--headers X-Key:[redacted]');
    expect(logged).not.toContain('sample-value');
    expect(error?.message).toContain('--headers X-Key:[redacted]');
  });
});
