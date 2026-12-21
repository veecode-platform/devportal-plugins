import {
  ApiBlueprint,
  createFrontendModule,
} from '@backstage/frontend-plugin-api';
import {
  gitlabAuthApiRef,
  googleAuthApiRef,
  microsoftAuthApiRef,
  oktaAuthApiRef,
  oneloginAuthApiRef,
  OAuthApi,
  OpenIdConnectApi,
} from '@backstage/core-plugin-api';
import {
  KubernetesAuthProviders,
  KubernetesAuthProvidersApi,
  kubernetesAuthProvidersApiRef,
  ServerSideKubernetesAuthProvider,
} from '@backstage/plugin-kubernetes-react';

/** Auth provider name a cluster uses to have its token resolved by the getsecret backend module. */
export const VEECODE_AUTH_PROVIDER = 'veecodeauth';

/**
 * The stock Kubernetes auth providers plus `veecodeauth`, resolved on the server
 * (the backend module reads the token from a Secret, an environment variable or a file).
 * Every other provider is delegated to the stock implementation unchanged.
 */
export class VeecodeKubernetesAuthProviders
  implements KubernetesAuthProvidersApi
{
  private readonly stock: KubernetesAuthProviders;
  private readonly serverSide = new ServerSideKubernetesAuthProvider();

  constructor(options: {
    microsoftAuthApi: OAuthApi;
    googleAuthApi: OAuthApi;
    oidcProviders?: { [key: string]: OpenIdConnectApi };
  }) {
    this.stock = new KubernetesAuthProviders(options);
  }

  async decorateRequestBodyForAuth(authProvider: string, requestBody: any) {
    if (authProvider === VEECODE_AUTH_PROVIDER) {
      return this.serverSide.decorateRequestBodyForAuth(requestBody);
    }
    return this.stock.decorateRequestBodyForAuth(authProvider, requestBody);
  }

  async getCredentials(authProvider: string) {
    if (authProvider === VEECODE_AUTH_PROVIDER) {
      return this.serverSide.getCredentials();
    }
    return this.stock.getCredentials(authProvider);
  }
}

/**
 * Replaces the `api:kubernetes/auth-providers` extension of the Kubernetes
 * plugin with one that also knows `veecodeauth`. Same deps as the stock one.
 */
export const veecodeKubernetesAuthModule = createFrontendModule({
  pluginId: 'kubernetes',
  extensions: [
    ApiBlueprint.make({
      name: 'auth-providers',
      params: defineParams =>
        defineParams({
          api: kubernetesAuthProvidersApiRef,
          deps: {
            gitlabAuthApi: gitlabAuthApiRef,
            googleAuthApi: googleAuthApiRef,
            microsoftAuthApi: microsoftAuthApiRef,
            oktaAuthApi: oktaAuthApiRef,
            oneloginAuthApi: oneloginAuthApiRef,
          },
          factory: ({
            gitlabAuthApi,
            googleAuthApi,
            microsoftAuthApi,
            oktaAuthApi,
            oneloginAuthApi,
          }) =>
            new VeecodeKubernetesAuthProviders({
              microsoftAuthApi,
              googleAuthApi,
              oidcProviders: {
                gitlab: gitlabAuthApi,
                google: googleAuthApi,
                microsoft: microsoftAuthApi,
                okta: oktaAuthApi,
                onelogin: oneloginAuthApi,
              },
            }),
        }),
    }),
  ],
});

export default veecodeKubernetesAuthModule;
