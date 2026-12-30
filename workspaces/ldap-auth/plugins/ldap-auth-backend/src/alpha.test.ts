import {
    ldapAuthExtensionPoint,
    default as ldapAuthModule,
    tokenValidatorFactory,
} from './alpha';
import {
    mockCredentials,
    mockServices,
    startTestBackend,
} from '@backstage/backend-test-utils';
import request from 'supertest';
import { COOKIE_FIELD_KEY, JWTTokenValidator } from './jwt';
import Keyv from 'keyv';
import { createBackendModule } from '@backstage/backend-plugin-api';
import authBackend from '@backstage/plugin-auth-backend';

const jwtWithClaims = (claims: object) =>
    [
        'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9',
        Buffer.from(JSON.stringify(claims)).toString('base64url'),
        'c2lnbmF0dXJl',
    ].join('.');

describe('ldapProvider new backend system', () => {
    it('extension point should work', async () => {
        let invalidateTokenMock;
        const ldapAuthenticationMock = jest.fn(() =>
            Promise.resolve({
                dn: 'test',
                uid: 'test',
                givenName: 'test',
                cn: 'test',
                uidNumber: 'test',
                gidNumber: '42423',
                homeDirectory: '/home',
                mail: 'test@example.com',
                sn: 'mock',
            })
        );

        const authHandlerMock = jest.fn(() =>
            Promise.resolve({
                email: 'test@example.com',
                displayName: 'test',
            })
        );

        const signIn = jest.fn(() =>
            Promise.resolve({
                token: 'random',
            })
        );

        const createTokenValidator = () => {
            const token = new JWTTokenValidator(new Keyv());

            invalidateTokenMock = jest.fn(() => Promise.resolve());
            token.invalidateToken = invalidateTokenMock;
            return token;
        };
        const { server } = await startTestBackend({
            features: [
                authBackend,
                ldapAuthModule,
                createBackendModule({
                    pluginId: 'auth',
                    moduleId: 'ldap-ext',
                    register(reg) {
                        reg.registerInit({
                            deps: {
                                ldapAuth: ldapAuthExtensionPoint,
                            },
                            async init({ ldapAuth }) {
                                ldapAuth.set({
                                    tokenValidator: createTokenValidator(),
                                    resolvers: {
                                        ldapAuthentication:
                                            ldapAuthenticationMock,
                                    },
                                    authHandler: authHandlerMock as any,
                                    signIn: { resolver: signIn },
                                });
                            },
                        });
                    },
                }),
                mockServices.rootConfig.factory({
                    data: {
                        app: {
                            baseUrl: 'http://localhost:3000',
                        },
                        auth: {
                            providers: {
                                ldap: {
                                    test: {
                                        cookies: { secure: false },
                                        ldapAuthenticationOptions: {
                                            usernameAttribute: 'uid',
                                        },
                                    },
                                },
                            },
                        },
                    },
                }),
            ],
        });

        const agent = request.agent(server);
        await agent
            .post('/api/auth/ldap/refresh')
            .send({ username: 'hello', password: 'world' });

        expect(ldapAuthenticationMock).toHaveBeenCalled();
        expect(invalidateTokenMock).not.toHaveBeenCalled();

        expect(authHandlerMock).toHaveBeenCalled();
        expect(signIn).toHaveBeenCalled();
    });

    async function startSessionBackend() {
        const isValidMock = jest.fn(() => Promise.resolve(true));
        const checkUserExists = jest.fn(() => Promise.resolve(true));
        const signIn = jest.fn(() =>
            Promise.resolve({
                token: jwtWithClaims({
                    sub: 'user:default/test',
                    ent: [],
                    exp: Math.floor(Date.now() / 1000) + 60,
                }),
            })
        );
        const createTokenValidator = () => {
            const token = new JWTTokenValidator(new Keyv());
            token.isValid = isValidMock;
            token.invalidateToken = jest.fn(() => Promise.resolve());
            return token;
        };
        const { server } = await startTestBackend({
            features: [
                authBackend,
                ldapAuthModule,
                tokenValidatorFactory({ createTokenValidator }),
                createBackendModule({
                    pluginId: 'auth',
                    moduleId: 'ldap-session',
                    register(reg) {
                        reg.registerInit({
                            deps: {
                                ldapAuth: ldapAuthExtensionPoint,
                            },
                            async init({ ldapAuth }) {
                                ldapAuth.set({
                                    resolvers: { checkUserExists },
                                    authHandler: jest.fn(() =>
                                        Promise.resolve({
                                            profile: { displayName: 'test' },
                                        })
                                    ) as any,
                                    signIn: { resolver: signIn },
                                });
                            },
                        });
                    },
                }),
                mockServices.rootConfig.factory({
                    data: {
                        app: {
                            baseUrl: 'http://localhost:3000',
                        },
                        auth: {
                            providers: {
                                ldap: {
                                    test: {
                                        cookies: { secure: false },
                                        ldapAuthenticationOptions: {
                                            usernameAttribute: 'uid',
                                        },
                                    },
                                },
                            },
                        },
                    },
                }),
            ],
        });

        return { server, checkUserExists, signIn };
    }

    it('service refuses a cookie the auth backend cannot verify', async () => {
        const { server, checkUserExists, signIn } =
            await startSessionBackend();
        const cookie = jwtWithClaims({
            sub: 'user:default/test',
            exp: Math.floor(Date.now() / 1000) + 60,
        });

        const agent = request.agent(server);
        const res = await agent
            .post('/api/auth/ldap/refresh')
            .set('Cookie', [`${COOKIE_FIELD_KEY}=${cookie}`])
            .send({});

        expect(res.status).toBe(401);
        expect(checkUserExists).not.toHaveBeenCalled();
        expect(signIn).not.toHaveBeenCalled();
    });

    it('service restores a session from a cookie the auth backend verifies', async () => {
        const { server, checkUserExists, signIn } =
            await startSessionBackend();
        const cookie = mockCredentials.user.token('user:default/test');

        const agent = request.agent(server);
        const res = await agent
            .post('/api/auth/ldap/refresh')
            .set('Cookie', [
                `${COOKIE_FIELD_KEY}=${encodeURIComponent(cookie)}`,
            ])
            .send({});

        expect(res.status).toBe(200);
        expect(checkUserExists).toHaveBeenCalled();
        expect(signIn).toHaveBeenCalled();
    });
});
