import { VeecodeKubernetesAuthProviders, VEECODE_AUTH_PROVIDER } from './module';

const oauth = {} as any;

describe('VeecodeKubernetesAuthProviders', () => {
  const providers = new VeecodeKubernetesAuthProviders({
    microsoftAuthApi: oauth,
    googleAuthApi: oauth,
  });

  it('resolves veecodeauth on the server: no token from the browser', async () => {
    expect(await providers.getCredentials(VEECODE_AUTH_PROVIDER)).toEqual({});
    const body = { entity: { metadata: { name: 'x' } } } as any;
    expect(
      await providers.decorateRequestBodyForAuth(VEECODE_AUTH_PROVIDER, body),
    ).toBe(body);
  });

  it('keeps the stock server-side providers', async () => {
    expect(await providers.getCredentials('serviceAccount')).toEqual({});
  });

  it('still rejects an unknown provider', async () => {
    await expect(providers.getCredentials('nope')).rejects.toThrow(
      /no KubernetesAuthProvider/,
    );
  });
});
