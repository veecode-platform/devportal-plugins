/* eslint-disable jest/no-export -- the package had no eslint configuration before the Backstage bump; the violation is older, and is checked only now */
import { AuthResolverContext } from '@backstage/plugin-auth-node';
import type { AuthService } from '@backstage/backend-plugin-api';
import { ProviderLdapAuthProvider } from './provider';
import { defaultCheckUserExists, defaultLDAPAuthentication } from './ldap';
import { defaultAuthHandler, defaultSigninResolver } from './auth';
import { COOKIE_FIELD_KEY, JWTTokenValidator } from './jwt';
import { AuthenticationOptions } from 'ldap-authentication';
import jwt, { JwtPayload } from 'jsonwebtoken';
import { AuthenticationError } from '@backstage/errors';
import { AUTH_MISSING_CREDENTIALS, JWT_INVALID_TOKEN } from './errors';
import Keyv from 'keyv';

const AUTH_SIGNING_KEY = 'auth-backend-signing-key';

// Stands in for coreServices.auth: it verifies user tokens against the signing
// key and reports the principal the way AuthService.authenticate does.
const auth = {
    authenticate: async (token: string) => {
        let payload: JwtPayload;
        try {
            payload = jwt.verify(token, AUTH_SIGNING_KEY) as JwtPayload;
        } catch (error) {
            throw new AuthenticationError('Invalid token', error as Error);
        }
        const { sub, actor } = payload;
        return {
            $$type: '@backstage/BackstageCredentials',
            principal: {
                type: 'user',
                userEntityRef: sub,
                ...(actor && { actor: { type: 'service', subject: actor } }),
            },
        };
    },
    isPrincipal: (credentials: { principal: { type: string } }, type: string) =>
        credentials.principal.type === type,
} as unknown as AuthService;

export function createProvider({ withAuth = true } = {}) {
    const sub = 'my-uid-name';
    const token = jwt.sign({ sub }, AUTH_SIGNING_KEY, {
        expiresIn: '1min',
    });
    const authHandler = jest.fn(
        defaultAuthHandler
    ) as typeof defaultAuthHandler;
    const checkUserExists = jest.fn(() =>
        Promise.resolve(true)
    ) as typeof defaultCheckUserExists;
    const signInResolver = jest.fn(
        defaultSigninResolver
    ) as typeof defaultSigninResolver;
    const signInWithCatalogUser = jest.fn(async ({}) => ({
        token,
    }));
    const findCatalogUser = jest.fn(async ({}) => ({
        profile: {
            email: 'myemail@example.com',
            displayName: 'John Doeh',
        },
    }));
    const ldapAuthentication = jest.fn(
        async (
            username: string,
            password: string,
            ldapAuthOptions: AuthenticationOptions
        ) =>
            defaultLDAPAuthentication(
                username,
                password,
                ldapAuthOptions,
                (options: AuthenticationOptions) =>
                    Promise.resolve({
                        [options.usernameAttribute as string]: sub,
                    })
            )
    ) as typeof defaultLDAPAuthentication;
    const tokenValidator = new JWTTokenValidator(new Keyv());
    const provider = new ProviderLdapAuthProvider({
        resolverContext: {
            signInWithCatalogUser,
            findCatalogUser,
        } as unknown as AuthResolverContext,
        authHandler,
        checkUserExists,
        signInResolver,
        ldapAuthentication,
        auth: withAuth ? auth : undefined,
        tokenValidator,
        cookies: {
            field: COOKIE_FIELD_KEY,
            secure: true,
        },
        ldapAuthenticationOptions: { ldapOpts: { url: 'localhost' } },
    });

    return {
        provider,
        sub,
        token,
        tokenValidator,
        authHandler,
        checkUserExists,
        signInResolver,
        ldapAuthentication,
        signInWithCatalogUser,
        findCatalogUser,
    };
}

describe('LdapAuthProvider login tests', () => {
    it('Test refresh for login with username and password', async () => {
        const {
            provider,
            sub,
            token,
            ldapAuthentication,
            authHandler,
            checkUserExists,
        } = createProvider();
        const reqMock = {
            body: { username: sub, password: 'hello-world' },
            // [COOKIE_FIELD_KEY]: 'token-for-user:my-uid-name',
            method: 'POST',
        };
        const resMock = {
            cookie: jest.fn(),
            json: jest.fn(),
            clearCookie: jest.fn(),
        };
        await provider.refresh(reqMock as any, resMock as any);
        expect(resMock.json).toHaveBeenCalledWith({
            backstageIdentity: {
                identity: {
                    ownershipEntityRefs: [],
                    type: 'user',
                    userEntityRef: sub,
                },
                token,
            },
            profile: undefined,
            providerInfo: {},
        });
        expect(authHandler).toHaveBeenCalledTimes(1);
        expect(ldapAuthentication).toHaveBeenCalledTimes(1);
        expect(checkUserExists).not.toHaveBeenCalled();
        expect(resMock.cookie).toHaveBeenCalled();
        expect(resMock.clearCookie).not.toHaveBeenCalled();
    });

    it('Test refresh with token', async () => {
        const {
            provider,
            sub,
            token,
            ldapAuthentication,
            authHandler,
            checkUserExists,
        } = createProvider();
        const oldToken = jwt.sign({ sub }, AUTH_SIGNING_KEY, {
            expiresIn: '1min',
        });
        const reqMock = {
            body: {},
            cookies: { [COOKIE_FIELD_KEY]: oldToken },
            method: 'POST',
        };
        const resMock = {
            cookie: jest.fn(),
            json: jest.fn(),
            clearCookie: jest.fn(),
        };
        await provider.refresh(reqMock as any, resMock as any);
        expect(resMock.json).toHaveBeenCalledWith({
            backstageIdentity: {
                identity: {
                    ownershipEntityRefs: [],
                    type: 'user',
                    userEntityRef: sub,
                },
                token,
            },
            profile: undefined,
            providerInfo: {},
        });
        expect(authHandler).toHaveBeenCalledTimes(1);
        expect(ldapAuthentication).not.toHaveBeenCalled();
        expect(checkUserExists).toHaveBeenCalledTimes(1);
        expect(resMock.cookie).toHaveBeenCalled();
        expect(resMock.clearCookie).not.toHaveBeenCalled();
    });

    it('Test refresh should not accept GET', async () => {
        const {
            provider,
            sub,
            ldapAuthentication,
            authHandler,
            checkUserExists,
        } = createProvider();
        const oldToken = jwt.sign({ sub }, AUTH_SIGNING_KEY, {
            expiresIn: '1min',
        });
        const reqMock = {
            body: {},
            cookies: { [COOKIE_FIELD_KEY]: oldToken },
            method: 'GET',
        };
        const resMock = {
            cookie: jest.fn(),
            json: jest.fn(),
            clearCookie: jest.fn(),
        };
        await expect(
            provider.refresh(reqMock as any, resMock as any)
        ).rejects.toEqual(new AuthenticationError('Method not allowed'));
        expect(resMock.json).not.toHaveBeenCalled();
        expect(authHandler).not.toHaveBeenCalled();
        expect(ldapAuthentication).not.toHaveBeenCalled();
        expect(checkUserExists).not.toHaveBeenCalled();
        expect(resMock.cookie).not.toHaveBeenCalled();
        expect(resMock.clearCookie).toHaveBeenCalledWith(COOKIE_FIELD_KEY);
    });

    it('Test refresh should throw right error if missing credentials or token', async () => {
        const { provider, ldapAuthentication, authHandler, checkUserExists } =
            createProvider();
        const reqMock = {
            body: {},
            cookies: {},
            method: 'POST',
        };
        const resMock = {
            cookie: jest.fn(),
            json: jest.fn(),
            clearCookie: jest.fn(),
        };
        await expect(
            provider.refresh(reqMock as any, resMock as any)
        ).rejects.toEqual(new AuthenticationError(AUTH_MISSING_CREDENTIALS));
        expect(resMock.json).not.toHaveBeenCalled();
        expect(authHandler).not.toHaveBeenCalled();
        expect(ldapAuthentication).not.toHaveBeenCalled();
        expect(checkUserExists).not.toHaveBeenCalled();
        expect(resMock.cookie).not.toHaveBeenCalled();
        expect(resMock.clearCookie).toHaveBeenCalledWith(COOKIE_FIELD_KEY);
    });
});

describe('LdapAuthProvider session cookie verification', () => {
    const tokenFromOtherKey = (sub: string) =>
        jwt.sign({ sub }, 'other-signing-key', { expiresIn: '1min' });
    const resMockFor = () => ({
        cookie: jest.fn(),
        json: jest.fn(),
        clearCookie: jest.fn(),
        status: jest.fn(),
        end: jest.fn(),
    });

    it('Test refresh accepts only a cookie the auth service verifies', async () => {
        const { provider, sub, checkUserExists, signInWithCatalogUser } =
            createProvider();
        const reqMock = {
            body: {},
            cookies: { [COOKIE_FIELD_KEY]: tokenFromOtherKey(sub) },
            method: 'POST',
        };
        const resMock = resMockFor();
        await expect(
            provider.refresh(reqMock as any, resMock as any)
        ).rejects.toThrow(JWT_INVALID_TOKEN);
        expect(checkUserExists).not.toHaveBeenCalled();
        expect(signInWithCatalogUser).not.toHaveBeenCalled();
        expect(resMock.cookie).not.toHaveBeenCalled();
        expect(resMock.clearCookie).toHaveBeenCalledWith(COOKIE_FIELD_KEY);
    });

    it('Test refresh rejects a user token issued on behalf of a service', async () => {
        const { provider, sub, checkUserExists } = createProvider();
        const delegatedToken = jwt.sign(
            { sub, actor: 'plugin:catalog' },
            AUTH_SIGNING_KEY,
            { expiresIn: '1min' }
        );
        const reqMock = {
            body: {},
            cookies: { [COOKIE_FIELD_KEY]: delegatedToken },
            method: 'POST',
        };
        const resMock = resMockFor();
        await expect(
            provider.refresh(reqMock as any, resMock as any)
        ).rejects.toThrow(JWT_INVALID_TOKEN);
        expect(checkUserExists).not.toHaveBeenCalled();
        expect(resMock.cookie).not.toHaveBeenCalled();
    });

    it('Test refresh refuses cookie sessions when no auth service is given', async () => {
        const { provider, token, checkUserExists } = createProvider({
            withAuth: false,
        });
        const reqMock = {
            body: {},
            cookies: { [COOKIE_FIELD_KEY]: token },
            method: 'POST',
        };
        const resMock = resMockFor();
        await expect(
            provider.refresh(reqMock as any, resMock as any)
        ).rejects.toThrow(JWT_INVALID_TOKEN);
        expect(checkUserExists).not.toHaveBeenCalled();
        expect(resMock.cookie).not.toHaveBeenCalled();
    });

    it('Test password login works when no auth service is given', async () => {
        const { provider, sub, token } = createProvider({ withAuth: false });
        const reqMock = {
            body: { username: sub, password: 'hello-world' },
            method: 'POST',
        };
        const resMock = resMockFor();
        await provider.refresh(reqMock as any, resMock as any);
        expect(resMock.json).toHaveBeenCalledWith(
            expect.objectContaining({
                backstageIdentity: expect.objectContaining({ token }),
            })
        );
    });

    it('Test password login does not invalidate a cookie the auth service does not verify', async () => {
        const { provider, sub, tokenValidator } = createProvider();
        const invalidateToken = jest.spyOn(tokenValidator, 'invalidateToken');
        const reqMock = {
            body: { username: sub, password: 'hello-world' },
            cookies: { [COOKIE_FIELD_KEY]: tokenFromOtherKey('other-user') },
            method: 'POST',
        };
        const resMock = resMockFor();
        await provider.refresh(reqMock as any, resMock as any);
        expect(resMock.json).toHaveBeenCalled();
        expect(invalidateToken).not.toHaveBeenCalled();
    });

    it('Test password login succeeds with an expired cookie', async () => {
        const { provider, sub } = createProvider();
        const expiredToken = jwt.sign(
            {
                sub,
                exp: Math.floor(Date.now() / 1000) - 10,
            },
            AUTH_SIGNING_KEY
        );
        const reqMock = {
            body: { username: sub, password: 'hello-world' },
            cookies: { [COOKIE_FIELD_KEY]: expiredToken },
            method: 'POST',
        };
        const resMock = resMockFor();
        await provider.refresh(reqMock as any, resMock as any);
        expect(resMock.json).toHaveBeenCalled();
        expect(resMock.clearCookie).not.toHaveBeenCalled();
    });

    it('Test logout revokes only a cookie the auth service verifies', async () => {
        const { provider, sub, tokenValidator } = createProvider();
        const logout = jest.spyOn(tokenValidator, 'logout');
        const reqMock = {
            body: {},
            cookies: { [COOKIE_FIELD_KEY]: tokenFromOtherKey(sub) },
            method: 'POST',
        };
        const resMock = resMockFor();
        resMock.status.mockReturnValue(resMock);
        await provider.logout(reqMock as any, resMock as any);
        expect(logout).not.toHaveBeenCalled();
        expect(resMock.clearCookie).toHaveBeenCalledWith(COOKIE_FIELD_KEY);
        expect(resMock.status).toHaveBeenCalledWith(200);
    });

    it('Test refresh refuses a cookie when the token validator answers false', async () => {
        const { provider, token, tokenValidator, signInWithCatalogUser } =
            createProvider();
        jest.spyOn(tokenValidator, 'isValid').mockResolvedValue(
            false as unknown as true
        );
        const reqMock = {
            body: {},
            cookies: { [COOKIE_FIELD_KEY]: token },
            method: 'POST',
        };
        const resMock = resMockFor();
        await expect(
            provider.refresh(reqMock as any, resMock as any)
        ).rejects.toThrow(JWT_INVALID_TOKEN);
        expect(signInWithCatalogUser).not.toHaveBeenCalled();
    });

    it('Test logout clears the cookie when the revocation cannot be stored', async () => {
        const { provider, token, tokenValidator } = createProvider();
        jest.spyOn(tokenValidator, 'logout').mockRejectedValue(
            new Error('store unavailable')
        );
        const reqMock = {
            body: {},
            cookies: { [COOKIE_FIELD_KEY]: token },
            method: 'POST',
        };
        const resMock = resMockFor();
        await expect(
            provider.logout(reqMock as any, resMock as any)
        ).rejects.toThrow('store unavailable');
        expect(resMock.clearCookie).toHaveBeenCalledWith(COOKIE_FIELD_KEY);
    });

    it('a malformed cookie is refused like any invalid one', async () => {
        const { provider, token } = createProvider();
        jest.spyOn(auth, 'authenticate').mockRejectedValue(
            Object.assign(new Error('Failed to parse the decoded payload'), {
                name: 'JWTInvalid',
                code: 'ERR_JWT_INVALID',
            })
        );
        const reqMock = {
            body: {},
            cookies: { [COOKIE_FIELD_KEY]: token },
            method: 'POST',
        };
        const resMock: any = resMockFor();
        resMock.status.mockReturnValue(resMock);

        await expect(
            provider.refresh(reqMock as any, resMock as any)
        ).rejects.toThrow(JWT_INVALID_TOKEN);
        await provider.logout(reqMock as any, resMock as any);
        expect(resMock.status).toHaveBeenCalledWith(200);
        jest.restoreAllMocks();
    });

    describe('when the store of ended sessions does not answer', () => {
        function withoutStore() {
            const created = createProvider();
            jest.spyOn(created.tokenValidator, 'isValid').mockRejectedValue(
                new Error('store unavailable')
            );
            return {
                ...created,
                resMock: resMockFor(),
                reqMock: {
                    body: {},
                    cookies: { [COOKIE_FIELD_KEY]: created.token },
                    method: 'POST',
                },
            };
        }

        it('logout clears the cookie and does not answer 200', async () => {
            const { provider, reqMock, resMock } = withoutStore();

            await expect(
                provider.logout(reqMock as any, resMock as any)
            ).rejects.toThrow('store unavailable');
            expect(resMock.clearCookie).toHaveBeenCalledWith(COOKIE_FIELD_KEY);
            expect(resMock.status).not.toHaveBeenCalled();
        });

        it('a reload names the failure instead of an invalid token', async () => {
            const { provider, reqMock, resMock } = withoutStore();

            await expect(
                provider.refresh(reqMock as any, resMock as any)
            ).rejects.toThrow('store unavailable');
        });

        it('the password still signs in', async () => {
            const { provider, reqMock, resMock } = withoutStore();

            await provider.refresh(
                {
                    ...reqMock,
                    body: { username: 'my-uid-name', password: 'secret' },
                } as any,
                resMock as any
            );
            expect(resMock.json).toHaveBeenCalled();
        });
    });
});

describe('LdapAuthProvider token invalidation tests', () => {
    afterEach(() => {
        jest.useRealTimers();
    });
    it('Test refresh the old token should be invalid', async () => {
        const timer = jest.useFakeTimers();

        const oldToken = jwt.sign({ sub: 'my-uid-name' }, AUTH_SIGNING_KEY, {
            expiresIn: '1min',
        });
        timer.advanceTimersByTime(2000);
        const { provider, sub, token } = createProvider();

        const reqMock = {
            body: {},
            cookies: { [COOKIE_FIELD_KEY]: oldToken },
            method: 'POST',
        };
        const resMock = {
            cookie: jest.fn(),
            json: jest.fn(),
            clearCookie: jest.fn(),
        };
        await provider.refresh(reqMock as any, resMock as any);
        expect(resMock.json).toHaveBeenCalledWith({
            backstageIdentity: {
                identity: {
                    ownershipEntityRefs: [],
                    type: 'user',
                    userEntityRef: sub,
                },
                token,
            },
            profile: undefined,
            providerInfo: {},
        });
        // Not I redo the request with the old token
        timer.advanceTimersByTime(2000);
        await expect(
            provider.refresh(reqMock as any, resMock as any)
        ).rejects.toThrow(JWT_INVALID_TOKEN);
    });

    it('Test refresh the new token should be valid', async () => {
        const timer = jest.useFakeTimers();

        const oldToken = jwt.sign({ sub: 'my-uid-name' }, AUTH_SIGNING_KEY, {
            expiresIn: '1min',
        });
        timer.advanceTimersByTime(2000);
        const { provider, sub, token, signInWithCatalogUser } =
            createProvider();

        const reqMock = {
            body: {},
            cookies: { [COOKIE_FIELD_KEY]: oldToken },
            method: 'POST',
        };
        const resMock = {
            cookie: jest.fn(),
            json: jest.fn(),
            clearCookie: jest.fn(),
        };
        await provider.refresh(reqMock as any, resMock as any);
        expect(resMock.json).toHaveBeenCalledWith({
            backstageIdentity: {
                identity: {
                    ownershipEntityRefs: [],
                    type: 'user',
                    userEntityRef: sub,
                },
                token,
            },
            profile: undefined,
            providerInfo: {},
        });

        // Not I redo the request with the new token
        timer.advanceTimersByTime(2000);
        const newToken = jwt.sign({ sub: 'my-uid-name' }, AUTH_SIGNING_KEY, {
            expiresIn: '1min',
        });
        signInWithCatalogUser.mockReturnValue(
            Promise.resolve({
                token: newToken,
            })
        );
        reqMock.cookies[COOKIE_FIELD_KEY] = token;
        await expect(
            provider.refresh(reqMock as any, resMock as any)
        ).resolves.toEqual(undefined);
        expect(resMock.json).toHaveBeenLastCalledWith({
            backstageIdentity: {
                identity: {
                    ownershipEntityRefs: [],
                    type: 'user',
                    userEntityRef: sub,
                },
                token: newToken,
            },
            profile: undefined,
            providerInfo: {},
        });
    });
});

describe('LdapAuthProvider token logout', () => {
    afterEach(() => {
        jest.useRealTimers();
    });
    it('Logout should works', async () => {
        const timer = jest.useFakeTimers();

        const oldToken = jwt.sign({ sub: 'my-uid-name' }, AUTH_SIGNING_KEY, {
            expiresIn: '1min',
        });
        timer.advanceTimersByTime(2000);

        const { provider, token } = createProvider();
        const reqMock = {
            body: {},
            cookies: { [COOKIE_FIELD_KEY]: oldToken },
            method: 'POST',
        };

        const resMock: any = {
            cookie: jest.fn(),
            status: jest.fn(() => resMock),
            json: jest.fn(),
            clearCookie: jest.fn(),
            end: jest.fn(),
        };

        await provider.refresh(reqMock as any, resMock as any);
        // here we have that "token" is a valid token

        reqMock.cookies[COOKIE_FIELD_KEY] = token;
        timer.advanceTimersByTime(2000);
        await expect(
            provider.logout(reqMock as any, resMock as any)
        ).resolves.toEqual(undefined);

        expect(resMock.status).toHaveBeenCalledWith(200);
        expect(resMock.clearCookie).toHaveBeenCalledWith(COOKIE_FIELD_KEY);
        expect(resMock.end).toHaveBeenCalled();
        timer.advanceTimersByTime(2000);
        await expect(
            provider.refresh(reqMock as any, resMock as any)
        ).rejects.toThrow(JWT_INVALID_TOKEN);
    });
});
