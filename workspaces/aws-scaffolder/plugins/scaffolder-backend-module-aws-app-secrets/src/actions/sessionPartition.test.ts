import type { ActionsRegistryService } from '@backstage/backend-plugin-api/alpha';
import { mockCredentials } from '@backstage/backend-test-utils';
import { createMockActionContext } from '@backstage/plugin-scaffolder-node-test-utils';
import type { AppSecretsSettings } from '../config';
import {
  exampleAppRef,
  exampleComponent,
  exampleLoginSettings,
  exampleSettings,
  exampleUserRef,
  fakeWorld,
  type FakeWorld,
} from '../fixtures';
import { createEnsureAppLoginClientAction } from './ensureAppLoginClient';
import { registerListAppSecretsAction } from './listAppSecrets';
import { createRegisterAppSecretAction } from './registerAppSecret';

const mockStsSend = jest.fn();

jest.mock('@aws-sdk/client-sts', () => ({
  ...jest.requireActual('@aws-sdk/client-sts'),
  STSClient: jest.fn(() => ({ send: mockStsSend })),
}));

const exampleDeclarationUrl =
  'https://git.example.com/example-org/example-app/blob/main/apps/example-component/config/dev.yaml';

type RunAction = (deps: FakeWorld['deps']) => Promise<unknown>;

const actions: Record<string, RunAction> = {
  register: async deps => {
    const action = createRegisterAppSecretAction(deps);
    return action.handler({
      ...createMockActionContext(),
      input: {
        app: exampleAppRef,
        environment: 'dev',
        name: 'DATABASE_PASSWORD',
      },
      secrets: { value: 'example-value' },
      getInitiatorCredentials: async () => mockCredentials.user(exampleUserRef),
    } as unknown as Parameters<typeof action.handler>[0]);
  },
  'login client': async deps => {
    const action = createEnsureAppLoginClientAction(deps);
    return action.handler({
      ...createMockActionContext(),
      input: { app: exampleAppRef, environment: 'dev' },
      getInitiatorCredentials: async () => mockCredentials.user(exampleUserRef),
    } as unknown as Parameters<typeof action.handler>[0]);
  },
  list: async deps => {
    const register = jest.fn();
    registerListAppSecretsAction(
      { register } as unknown as ActionsRegistryService,
      deps,
    );
    return register.mock.calls[0][0].action({
      input: { app: exampleAppRef },
      credentials: mockCredentials.user(exampleUserRef),
      logger: { warn: jest.fn() },
    });
  },
};

/** The run ends at the refused AssumeRole, which already carries the policy. */
async function sessionResources(
  runAction: RunAction,
  settings: AppSecretsSettings,
): Promise<string[]> {
  mockStsSend.mockReset();
  mockStsSend.mockRejectedValue(new Error('example refusal'));
  const world = fakeWorld({
    components: [exampleComponent('example-component')],
    files: { [exampleDeclarationUrl]: 'secrets:\n  - DATABASE_PASSWORD\n' },
  });

  await expect(runAction({ ...world.deps, settings })).rejects.toThrow(
    'Could not assume the writer role',
  );

  const { Statement } = JSON.parse(mockStsSend.mock.calls[0][0].input.Policy);
  return Statement.flatMap(
    (statement: { Resource: string[] }) => statement.Resource,
  );
}

describe('the partition of the session policy', () => {
  it.each(Object.keys(actions))(
    'is the partition of the writer role in the %s action',
    async name => {
      const resources = await sessionResources(actions[name], {
        ...exampleSettings,
        region: 'us-gov-west-1',
        writerRoleArn:
          'arn:aws-us-gov:iam::123456789012:role/example-secret-writer',
        login: {
          ...exampleLoginSettings,
          region: 'us-gov-west-1',
          userPoolId: 'us-gov-west-1_ExamplePool',
        },
      });

      expect(resources).not.toHaveLength(0);
      for (const resource of resources) {
        expect(resource).toMatch(
          /^arn:aws-us-gov:(secretsmanager|cognito-idp):us-gov-west-1:/,
        );
      }
    },
  );
});
