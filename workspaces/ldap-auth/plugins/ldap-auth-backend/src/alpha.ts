import {
    RootConfigService,
    coreServices,
    createBackendModule,
    createExtensionPoint,
    createServiceFactory,
    createServiceRef,
} from '@backstage/backend-plugin-api';
import { authProvidersExtensionPoint } from '@backstage/plugin-auth-node';
import { JWTTokenValidator, TokenValidator } from './jwt';
import { ldap } from './provider';
import {
    LDAPResponse,
    ProviderCreateOptions,
    Resolvers,
    SignInResolver,
    AuthHandler,
} from './types';
import { createEndedSessionStore } from './endedSessionStore';

interface LdapAuthSetter {
    set(opt: ProviderCreateOptions): void;
}

class LdapAuthExt implements LdapAuthSetter {
    #authHandler: AuthHandler<Partial<LDAPResponse>> | undefined;
    #resolvers: Resolvers | undefined;
    #signInResolver: SignInResolver | undefined;
    #tokenValidatorExt: TokenValidator | undefined;
    set(opt: ProviderCreateOptions): void {
        this.#authHandler = opt.authHandler;
        this.#resolvers = opt.resolvers;
        this.#signInResolver = opt.signIn;
        this.#tokenValidatorExt = opt.tokenValidator;
    }

    get authHandler() {
        return this.#authHandler;
    }
    get resolvers() {
        return this.#resolvers;
    }
    get signInResolver() {
        return this.#signInResolver;
    }
    get tokenValidatorExt() {
        return this.#tokenValidatorExt;
    }
}
export const ldapAuthExtensionPoint = createExtensionPoint<LdapAuthSetter>({
    id: 'ldap-auth-extension',
});

export const tokenValidatorRef = createServiceRef<TokenValidator>({
    scope: 'plugin',
    id: 'token-validator',
    defaultFactory: async (service) =>
        createServiceFactory({
            service,
            deps: { database: coreServices.database },
            async factory({ database }) {
                return new JWTTokenValidator(
                    await createEndedSessionStore(database)
                );
            },
        }),
});

type TokenValidatorOptions = {
    createTokenValidator(
        config: RootConfigService
    ): TokenValidator | Promise<TokenValidator>;
};

export const tokenValidatorFactoryWithOptions = (
    options?: TokenValidatorOptions
) =>
    createServiceFactory({
        service: tokenValidatorRef,
        deps: {
            config: coreServices.rootConfig,
            database: coreServices.database,
        },
        async factory({ config, database }) {
            return (
                (await options?.createTokenValidator(config)) ||
                new JWTTokenValidator(await createEndedSessionStore(database))
            );
        },
    });

export const tokenValidatorFactory = Object.assign(
    tokenValidatorFactoryWithOptions,
    tokenValidatorFactoryWithOptions()
);

export default createBackendModule({
    pluginId: 'auth',
    moduleId: 'ldap',
    register(reg) {
        const ldapAuthSetter = new LdapAuthExt();
        reg.registerExtensionPoint<LdapAuthSetter>(
            ldapAuthExtensionPoint,
            ldapAuthSetter
        );

        reg.registerInit({
            deps: {
                providers: authProvidersExtensionPoint,
                tokenValidator: tokenValidatorRef,
                auth: coreServices.auth,
            },
            async init({ providers, tokenValidator, auth }) {
                providers.registerProvider({
                    providerId: 'ldap',
                    factory: ldap.create({
                        tokenValidator:
                            ldapAuthSetter.tokenValidatorExt || tokenValidator,
                        authHandler: ldapAuthSetter.authHandler,
                        resolvers: ldapAuthSetter.resolvers,
                        signIn: ldapAuthSetter.signInResolver,
                        auth,
                    }),
                });
            },
        });
    },
});
