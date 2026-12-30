import { createBackendModule } from '@backstage/backend-plugin-api';
import {
  mockServices,
  startTestBackend,
  TestBackend,
} from '@backstage/backend-test-utils';
import kubernetesPlugin, {
  AnonymousStrategy,
} from '@backstage/plugin-kubernetes-backend';
import { kubernetesAuthStrategyExtensionPoint } from '@backstage/plugin-kubernetes-node';
import kubernetesVeecodeModule from './module';

const backendProviders = [
  'aks',
  'aws',
  'azure',
  'google',
  'googleServiceAccount',
  'localKubectlProxy',
  'oidc',
  'serviceAccount',
];

const customAwsModule = createBackendModule({
  pluginId: 'kubernetes',
  moduleId: 'custom-aws',
  register(reg) {
    reg.registerInit({
      deps: { authStrategy: kubernetesAuthStrategyExtensionPoint },
      async init({ authStrategy }) {
        authStrategy.addAuthStrategy('aws', new AnonymousStrategy());
      },
    });
  },
});

describe('kubernetesVeecodeModule', () => {
  let backend: TestBackend | undefined;

  const start = async (
    modules: Parameters<typeof startTestBackend>[0]['features'],
    authProviders: string[],
    settings?: Record<string, boolean>,
  ) => {
    backend = await startTestBackend({
      features: [
        kubernetesPlugin,
        ...modules!,
        mockServices.rootConfig.factory({
          data: {
            kubernetes: {
              serviceLocatorMethod: { type: 'multiTenant' },
              clusterLocatorMethods: [
                {
                  type: 'config',
                  clusters: authProviders.map(authProvider => ({
                    name: `cluster-${authProvider}`,
                    url: 'https://cluster.example.com',
                    authProvider,
                    oidcTokenProvider: 'example',
                  })),
                },
              ],
            },
            ...(settings && { veecode: { kubernetes: settings } }),
          },
        }),
      ],
    });
    const response = await fetch(
      `http://localhost:${backend.server.port()}/api/kubernetes/clusters`,
    );
    return (await response.json()).items;
  };

  afterEach(async () => {
    await backend?.stop();
    backend = undefined;
  });

  it('keeps every auth provider of the Kubernetes backend', async () => {
    const expected = await start([], backendProviders);
    expect(expected).toHaveLength(backendProviders.length);
    await backend?.stop();

    await expect(
      start([kubernetesVeecodeModule], backendProviders),
    ).resolves.toEqual(expected);
  });

  it('accepts azureIdentity as another name of azure', async () => {
    await expect(
      start([kubernetesVeecodeModule], ['azureIdentity']),
    ).resolves.toHaveLength(1);
  });

  it('starts when another module registers one of the providers', async () => {
    await expect(
      start([customAwsModule, kubernetesVeecodeModule], ['aws']),
    ).resolves.toHaveLength(1);
    await backend?.stop();
    await expect(
      start([kubernetesVeecodeModule, customAwsModule], ['aws']),
    ).resolves.toHaveLength(1);
  });

  it('registers only serviceAccount when the setting is false', async () => {
    const settings = { addDefaultKubernetesAuthStrategies: false };
    await expect(
      start([kubernetesVeecodeModule], ['serviceAccount'], settings),
    ).resolves.toHaveLength(1);
    await backend?.stop();
    await expect(
      start([kubernetesVeecodeModule], ['aws'], settings),
    ).rejects.toThrow();
  });
});
