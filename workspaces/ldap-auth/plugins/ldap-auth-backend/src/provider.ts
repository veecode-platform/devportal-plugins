import type { Request, Response } from 'express';
import { authenticate, AuthenticationOptions } from 'ldap-authentication';
import { resolveProviderConfig, type ConfigLike } from './config';
import type {
    CookiesOptions,
    ProviderConstructor,
    ProviderCreateOptions,
    UserIdentityId,
} from './types';

// Provider factory for the new backend system - no longer uses createAuthProviderIntegration

import {
    AuthProviderRouteHandlers,
    AuthResolverContext,
} from '@backstage/plugin-auth-node';

import { AuthenticationError } from '@backstage/errors';
import type { AuthService } from '@backstage/backend-plugin-api';
import {
    AUTH_MISSING_CREDENTIALS,
    JWT_EXPIRED_TOKEN,
    JWT_INVALID_TOKEN,
} from './errors';

import {
    parseJwtPayload,
    COOKIE_FIELD_KEY,
    TokenValidator,
    TokenValidatorNoop,
    normalizeTime,
    JWTTokenValidator,
} from './jwt';
import {
    defaultAuthHandler,
    defaultSigninResolver,
    prepareBackstageIdentityResponse,
} from './auth';

import { defaultCheckUserExists, defaultLDAPAuthentication } from './ldap';

function isRefusedToken(error: unknown): boolean {
    if (!(error instanceof Error)) return false;
    const { code } = error as { code?: unknown };
    return (
        error.name === 'AuthenticationError' ||
        error.message === JWT_EXPIRED_TOKEN ||
        error.message === JWT_INVALID_TOKEN ||
        // The auth service lets the errors of jose for a malformed token through.
        (typeof code === 'string' && /^ERR_JW[ST]_/.test(code))
    );
}

export class ProviderLdapAuthProvider implements AuthProviderRouteHandlers {
    private readonly checkUserExists: typeof defaultCheckUserExists;
    private readonly ldapAuthentication: typeof defaultLDAPAuthentication;
    private readonly authHandler: typeof defaultAuthHandler;
    private readonly signInResolver: typeof defaultSigninResolver;
    private readonly resolverContext: AuthResolverContext;
    private readonly jwtValidator: TokenValidator;
    private readonly ldapAuthenticationOptions: AuthenticationOptions;
    private readonly cookies: CookiesOptions;
    private readonly auth?: AuthService;

    constructor(options: ProviderConstructor) {
        this.authHandler = options.authHandler;
        this.signInResolver = options.signInResolver;
        this.checkUserExists = options.checkUserExists;
        this.ldapAuthentication = options.ldapAuthentication;
        this.resolverContext = options.resolverContext;
        this.ldapAuthenticationOptions = options.ldapAuthenticationOptions;
        this.cookies = options.cookies as CookiesOptions;
        this.jwtValidator = options.tokenValidator || new TokenValidatorNoop();
        this.auth = options.auth;
    }

    // must keep this methods for the interface
    async start() {
        return;
    }
    async frameHandler() {
        return;
    }

    async check(uid: string): Promise<void | Error> {
        const exists = await this.checkUserExists(
            {
                ...this.ldapAuthenticationOptions,
                username: uid,
            },
            authenticate
        );
        if (!exists) throw new Error(JWT_INVALID_TOKEN);
    }

    // Returns the user of a session the auth backend signed and that is still
    // valid. isValid also rejects a session that was logged out or refreshed.
    // A failure that says nothing about the token, such as a store that does not
    // answer, is thrown.
    private async verifyCookie(
        token: string
    ): Promise<{ uid: string; userEntityRef: string } | undefined> {
        if (!this.auth) return undefined;
        try {
            const credentials = await this.auth.authenticate(token);
            if (
                !this.auth.isPrincipal(credentials, 'user') ||
                credentials.principal.actor
            ) {
                return undefined;
            }
            const { userEntityRef } = credentials.principal;
            if (!(await this.jwtValidator.isValid(token))) return undefined;

            // user is in format `[<kind>:][<namespace>/]<username>`
            const uid = userEntityRef.split(':').at(-1)!.split('/').at(-1)!;
            return { uid, userEntityRef };
        } catch (error) {
            if (isRefusedToken(error)) return undefined;
            throw error;
        }
    }

    async refresh(req: Request, res: Response): Promise<void> {
        try {
            if (req.method !== 'POST') {
                throw new AuthenticationError('Method not allowed');
            }
            const { username, password } = req.body;
            const ctx = this.resolverContext;
            const token = req.cookies?.[this.cookies.field];
            const session = token
                ? await this.verifyCookie(token as string).catch(error => {
                      // The password proves who the user is without the cookie.
                      if (username && password) return undefined;
                      throw error;
                  })
                : undefined;

            let result: UserIdentityId;
            let restoredUser: string | undefined;

            if (username && password) {
                const { uid } = await this.ldapAuthentication(
                    username,
                    password,
                    this.ldapAuthenticationOptions,
                    authenticate
                );
                result = { uid: uid as string };
            } else if (token) {
                if (!session) {
                    throw new AuthenticationError(JWT_INVALID_TOKEN);
                }
                await this.check(session.uid);

                result = { uid: session.uid };
                restoredUser = session.userEntityRef;
            } else {
                throw new AuthenticationError(AUTH_MISSING_CREDENTIALS);
            }

            // invalidate old token, only when it is a session we issued
            if (session) {
                await this.jwtValidator.invalidateToken(token as string);
            }

            // This is used to return a backstage formated profile object
            const { profile } = await this.authHandler(
                { uid: result.uid as string },
                ctx
            );

            // this sign-in the user into backstage and return an object with the token
            const backstageIdentity = await this.signInResolver(
                { profile, result },
                ctx
            );

            const { sub, exp } = parseJwtPayload(
                backstageIdentity.token as string
            );
            // The uid has no kind or namespace, so the resolver can find another
            // entity with the same name.
            if (restoredUser && sub !== restoredUser) {
                throw new AuthenticationError(JWT_INVALID_TOKEN);
            }

            const response = {
                providerInfo: {},
                profile,
                // this backstage user information from the token and formats
                // the reponse in way that's usable by the FE
                backstageIdentity:
                    prepareBackstageIdentityResponse(backstageIdentity),
            };

            // maxAge value should be relative to now()
            // if it's negative it's expired already
            // should not happen but in case it will trigger browser for login page
            const maxAge = Math.ceil(
                new Date(exp * 1000).valueOf() -
                    new Date().valueOf() +
                    ((this.jwtValidator as JWTTokenValidator)
                        ?.increaseTokenExpireMs || 0)
            );

            res.cookie(this.cookies.field, backstageIdentity.token, {
                maxAge,
                httpOnly: true,
                secure: this.cookies.secure,
            });

            res.json(response);
        } catch (e) {
            res.clearCookie(this.cookies.field);
            throw e;
        }
    }

    async logout(req: Request, res: Response): Promise<void> {
        // Set before the session is recorded as ended, so an error there still
        // clears the cookie.
        res.clearCookie(this.cookies.field);

        const token = req.cookies?.[this.cookies.field];
        if (token && (await this.verifyCookie(token as string))) {
            await this.jwtValidator.logout(
                token as string,
                normalizeTime(Date.now())
            );
        }

        res.status(200).end();
    }
}

export const ldap = {
    create(options: ProviderCreateOptions) {
        return (factoryOptions: {
            config: ConfigLike;
            // address of the auth plugin as the browser sees it
            baseUrl?: string;
            logger?: { warn(message: string): void };
            resolverContext: AuthResolverContext;
        }) => {
            const { config, baseUrl, logger, resolverContext } = factoryOptions;
            const cnf = resolveProviderConfig(config, {
                warn: message => logger?.warn(message),
            });

            if (!options.auth) {
                logger?.warn(
                    'ldap-auth: session cookies are refused because no auth service was given; pass { auth: coreServices.auth } to ldap.create'
                );
            }

            cnf.cookies = {
                field: cnf?.cookies?.field || COOKIE_FIELD_KEY,
                secure:
                    cnf?.cookies?.secure ??
                    baseUrl?.startsWith('https:') ??
                    false,
            };

            const authHandler =
                typeof options?.authHandler === 'function'
                    ? options?.authHandler
                    : defaultAuthHandler;

            const signInResolver =
                typeof options?.signIn?.resolver === 'function'
                    ? options?.signIn?.resolver
                    : defaultSigninResolver;

            // this is LDAP specific
            const ldapAuthentication =
                typeof options?.resolvers?.ldapAuthentication === 'function'
                    ? options?.resolvers?.ldapAuthentication
                    : defaultLDAPAuthentication;

            const checkUserExists =
                typeof options?.resolvers?.checkUserExists === 'function'
                    ? options?.resolvers?.checkUserExists
                    : defaultCheckUserExists;

            return new ProviderLdapAuthProvider({
                ldapAuthenticationOptions: cnf.ldapAuthenticationOptions,
                cookies: cnf.cookies,
                authHandler,
                signInResolver,
                checkUserExists,
                ldapAuthentication,
                resolverContext,
                tokenValidator: options.tokenValidator,
                auth: options.auth,
            });
        };
    },
};
