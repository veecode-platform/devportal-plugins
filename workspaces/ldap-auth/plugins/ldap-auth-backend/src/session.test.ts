import {
  coreServices,
  createBackendModule,
  createBackendPlugin,
  createServiceFactory,
  type AuthService,
  type BackendFeature,
} from '@backstage/backend-plugin-api';
import { authServiceFactory } from '@backstage/backend-defaults/auth';
import {
  mockServices,
  startTestBackend,
  TestDatabases,
} from '@backstage/backend-test-utils';
import authBackend from '@backstage/plugin-auth-backend';
import { authProvidersExtensionPoint } from '@backstage/plugin-auth-node';
import { catalogServiceMock } from '@backstage/plugin-catalog-node/testUtils';
import ldap from 'ldapjs';
import type { AddressInfo, Server as NetServer, Socket } from 'net';
import request from 'supertest';
import ldapAuthModule, {
  defaultCheckUserExists,
  defaultLDAPAuthentication,
  ldapAuthExtensionPoint,
} from './index';
import { COOKIE_FIELD_KEY } from './jwt';

// These tests run the real auth service, the signing keys of the auth backend
// and an LDAP server in this process, so a session goes through every check it
// meets in a portal.

const BASE_DN = 'ou=people,dc=example,dc=org';
const ADMIN = { dn: 'cn=admin,dc=example,dc=org', password: 'admin-password' };
const ANN = { username: 'ann', password: ' correct horse battery ' };

const user = (name: string, namespace = 'default') => ({
  apiVersion: 'backstage.io/v1alpha1',
  kind: 'User',
  metadata: { name, namespace },
  spec: { profile: { displayName: name }, memberOf: [] },
});

async function startLdapServer() {
  const people = new Map([[ANN.username, ANN.password]]);
  const dnOf = (uid: string) => `uid=${uid},${BASE_DN}`;
  const server = ldap.createServer();

  server.bind('dc=example,dc=org', (req: any, res: any, next: any) => {
    const bound = req.dn.toString();
    const known = [...people].some(
      ([uid, password]) => dnOf(uid) === bound && password === req.credentials,
    );
    const isAdmin = bound === ADMIN.dn && req.credentials === ADMIN.password;
    if (!known && !isAdmin) {
      return next(new ldap.InvalidCredentialsError());
    }
    res.end();
    return next();
  });

  server.search(BASE_DN, (req: any, res: any, next: any) => {
    const base = req.dn.toString();
    const entries = [...people.keys()]
      .map(uid => ({
        dn: dnOf(uid),
        attributes: { uid, objectclass: 'inetOrgPerson' },
      }))
      .filter(({ dn }) => base === BASE_DN || base === dn);
    if (base !== BASE_DN && entries.length === 0) {
      return next(new ldap.NoSuchObjectError(base));
    }
    entries
      .filter(({ attributes }) => req.filter.matches(attributes))
      .forEach(entry => res.send(entry));
    res.end();
    return next();
  });

  // A client that fails to bind leaves its connection open.
  const sockets = new Set<Socket>();
  const { server: netServer } = server as unknown as { server: NetServer };
  netServer.on('connection', socket => sockets.add(socket));

  await new Promise<void>(resolve => {
    server.listen(0, '127.0.0.1', () => resolve());
  });
  const { port } = netServer.address() as AddressInfo;
  return {
    url: `ldap://127.0.0.1:${port}`,
    remove: (uid: string) => people.delete(uid),
    stop: () =>
      new Promise<void>(resolve => {
        server.close(() => resolve());
        sockets.forEach(socket => socket.destroy());
      }),
  };
}

async function startPortal(options: {
  url: string;
  withAdmin?: boolean;
  publicUrl?: string;
  cookies?: { secure: boolean };
  features?: BackendFeature[];
}) {
  const { url, withAdmin = true, publicUrl, cookies } = options;
  let reportsAuth: AuthService | undefined;

  const { server } = await startTestBackend({
    features: [
      authBackend,
      ldapAuthModule,
      authServiceFactory,
      // Users reach the portal at publicUrl, and the backend itself listens on
      // plain http, as it does behind a proxy that ends TLS.
      ...(publicUrl
        ? [
            createServiceFactory({
              service: coreServices.discovery,
              deps: {},
              factory: () => ({
                getBaseUrl: async (id: string): Promise<string> =>
                  `http://localhost:${server.port()}/api/${id}`,
                getExternalBaseUrl: async (id: string) =>
                  `${publicUrl}/api/${id}`,
              }),
            }),
          ]
        : []),
      catalogServiceMock.factory({
        entities: [user(ANN.username), user(ANN.username, 'partners')],
      }),
      // Another sign-in provider: it signs in the entity named in the request.
      createBackendModule({
        pluginId: 'auth',
        moduleId: 'other-provider',
        register(reg) {
          reg.registerInit({
            deps: { providers: authProvidersExtensionPoint },
            async init({ providers }) {
              providers.registerProvider({
                providerId: 'other',
                factory: ({ resolverContext }) => ({
                  async start() {},
                  async frameHandler() {},
                  async refresh(req, res) {
                    const { entityRef } = req.body;
                    res.json(
                      await resolverContext.signInWithCatalogUser({
                        entityRef,
                      }),
                    );
                  },
                }),
              });
            },
          });
        },
      }),
      createBackendPlugin({
        pluginId: 'reports',
        register(reg) {
          reg.registerInit({
            deps: { auth: coreServices.auth },
            async init({ auth }) {
              reportsAuth = auth;
            },
          });
        },
      }),
      ...(options.features ?? []),
      mockServices.rootConfig.factory({
        data: {
          app: { baseUrl: 'http://localhost:3000' },
          auth: {
            providers: {
              other: {},
              ldap: {
                ...(cookies && { cookies }),
                ldapAuthenticationOptions: {
                  userSearchBase: BASE_DN,
                  usernameAttribute: 'uid',
                  ...(withAdmin && {
                    adminDn: ADMIN.dn,
                    adminPassword: ADMIN.password,
                  }),
                  ldapOpts: { url },
                },
              },
            },
          },
        },
      }),
    ],
  });

  const call = (path: string, token?: string) => {
    const req = request(server).post(`/api/auth/${path}`);
    return token ? req.set('Cookie', `${COOKIE_FIELD_KEY}=${token}`) : req;
  };
  return {
    signIn: (credentials: object) => call('ldap/refresh').send(credentials),
    reload: (token: string) => call('ldap/refresh', token),
    signOut: (token: string) => call('ldap/logout', token),
    signInElsewhere: async (entityRef: string): Promise<string> =>
      (await call('other/refresh').send({ entityRef })).body.token,
    reportsAuth: reportsAuth!,
  };
}

const sessionCookie = (res: request.Response) =>
  /^backstage-token=([^;]*)/.exec(
    ([] as string[])
      .concat(res.get('Set-Cookie') ?? [])
      .find(cookie => cookie.startsWith(`${COOKIE_FIELD_KEY}=`)) ?? '',
  )?.[1];

jest.setTimeout(30_000);

describe('session of a portal user', () => {
  let ldapServer: Awaited<ReturnType<typeof startLdapServer>>;

  beforeEach(async () => {
    ldapServer = await startLdapServer();
  });

  afterEach(async () => {
    jest.useRealTimers();
    await ldapServer.stop();
  });

  async function startSession(options?: { withAdmin: boolean }) {
    const portal = await startPortal({ url: ldapServer.url, ...options });
    const res = await portal.signIn(ANN);
    expect(res.status).toBe(200);
    return { portal, res, token: sessionCookie(res)! };
  }

  it.each([{ withAdmin: true }, { withAdmin: false }])(
    'signs in with the password and restores the session on a reload: %p',
    async options => {
      const { portal, res, token } = await startSession(options);
      expect(res.body.backstageIdentity).toMatchObject({
        token,
        identity: { userEntityRef: 'user:default/ann' },
      });

      const reloaded = await portal.reload(token);
      expect(reloaded.status).toBe(200);
      expect(reloaded.body.backstageIdentity.identity.userEntityRef).toBe(
        'user:default/ann',
      );
      expect(sessionCookie(reloaded)).toBeTruthy();
    },
  );

  it.each([
    { publicUrl: 'https://portal.example.org', secure: true },
    { publicUrl: 'http://portal.example.org', secure: false },
    {
      publicUrl: 'https://portal.example.org',
      cookies: { secure: false },
      secure: false,
    },
    {
      publicUrl: 'http://portal.example.org',
      cookies: { secure: true },
      secure: true,
    },
  ])(
    'marks the cookie as Secure by the public address or the setting: %p',
    async ({ secure, ...options }) => {
      const portal = await startPortal({ url: ldapServer.url, ...options });
      const signedIn = await portal.signIn(ANN);
      const reloaded = await portal.reload(sessionCookie(signedIn)!);

      for (const res of [signedIn, reloaded]) {
        expect(res.status).toBe(200);
        expect(/; Secure/.test(String(res.get('Set-Cookie')))).toBe(secure);
      }
    },
  );

  it.each([{ withAdmin: true }, { withAdmin: false }])(
    'signs in and restores the session through resolvers that wrap the defaults: %p',
    async options => {
      const custom = createBackendModule({
        pluginId: 'auth',
        moduleId: 'ldap-custom',
        register(reg) {
          reg.registerInit({
            deps: { ldapAuth: ldapAuthExtensionPoint },
            async init({ ldapAuth }) {
              ldapAuth.set({
                resolvers: {
                  ldapAuthentication: (username, ...rest) =>
                    defaultLDAPAuthentication(username.toLowerCase(), ...rest),
                  checkUserExists: async (ldapOptions, searchFunction) =>
                    ldapOptions.username !== 'blocked' &&
                    defaultCheckUserExists(ldapOptions, searchFunction),
                },
              });
            },
          });
        },
      });
      const portal = await startPortal({
        url: ldapServer.url,
        features: [custom],
        ...options,
      });

      const signedIn = await portal.signIn({ ...ANN, username: 'ANN' });
      expect(signedIn.status).toBe(200);
      const reloaded = await portal.reload(sessionCookie(signedIn)!);
      expect(reloaded.status).toBe(200);
      const refused = await portal.signIn({ ...ANN, password: 'other' });
      expect(refused.status).toBeGreaterThanOrEqual(400);
    },
  );

  it('refuses a wrong password', async () => {
    const portal = await startPortal({ url: ldapServer.url });
    const res = await portal.signIn({ ...ANN, password: ANN.password.trim() });
    expect(res.status).toBeGreaterThanOrEqual(400);
    expect(sessionCookie(res)).toBe('');
  });

  it('ends the session at once on a sign-out', async () => {
    const { portal, token } = await startSession();

    const signedOut = await portal.signOut(token);
    expect(signedOut.status).toBe(200);
    expect(sessionCookie(signedOut)).toBe('');
    expect((await portal.reload(token)).status).toBe(401);
  });

  describe('with two backends on one database', () => {
    const databases = TestDatabases.create({ ids: ['SQLITE_3'] });
    let start: () => ReturnType<typeof startPortal>;

    beforeEach(async () => {
      const shared = await databases.init('SQLITE_3');
      const database = createServiceFactory({
        service: coreServices.database,
        deps: { plugin: coreServices.pluginMetadata },
        async factory({ plugin }) {
          const knex =
            plugin.getId() === 'auth'
              ? shared
              : await databases.init('SQLITE_3');
          return mockServices.database({ knex });
        },
      });
      start = () => startPortal({ url: ldapServer.url, features: [database] });
    });

    it('refuses a session that ended in the other backend, or before a restart', async () => {
      const [first, second] = [await start(), await start()];
      const token = sessionCookie(await first.signIn(ANN))!;

      expect((await first.signOut(token)).status).toBe(200);

      expect((await second.reload(token)).status).toBe(401);
      const restarted = await start();
      expect((await restarted.reload(token)).status).toBe(401);
    });

    it('restores in one backend a session that is open in the other', async () => {
      const [first, second] = [await start(), await start()];
      await new Promise(resolve => setTimeout(resolve, 1100));
      const token = sessionCookie(await first.signIn(ANN))!;

      expect((await second.reload(token)).status).toBe(200);
    });
  });

  it('starts a new session after a sign-out', async () => {
    const { portal, token } = await startSession();
    await portal.signOut(token);
    await new Promise(resolve => setTimeout(resolve, 1100));

    const res = await portal.signIn(ANN);
    expect(res.status).toBe(200);
    expect((await portal.reload(sessionCookie(res)!)).status).toBe(200);
  });

  it('refuses a session whose token has expired', async () => {
    const { portal, token } = await startSession();

    jest.useFakeTimers({
      now: Date.now() + 61 * 60 * 1000,
      doNotFake: [
        'hrtime',
        'nextTick',
        'performance',
        'queueMicrotask',
        'setImmediate',
        'clearImmediate',
        'setInterval',
        'clearInterval',
        'setTimeout',
        'clearTimeout',
      ],
    });
    expect((await portal.reload(token)).status).toBe(401);
  });

  it.each([{ withAdmin: true }, { withAdmin: false }])(
    'refuses the session of a user that left the LDAP directory: %p',
    async options => {
      const { portal, token } = await startSession(options);

      ldapServer.remove(ANN.username);
      const res = await portal.reload(token).timeout(3000);
      expect(res.status).toBeGreaterThanOrEqual(400);
      expect(sessionCookie(res)).toBe('');
    },
  );

  it('restores a session only for the user of the cookie', async () => {
    const portal = await startPortal({ url: ldapServer.url });
    const token = await portal.signInElsewhere('user:partners/ann');
    expect(token).toBeTruthy();

    const res = await portal.reload(token);
    expect(res.status).toBe(401);
    expect(sessionCookie(res)).toBe('');
  });

  it('accepts only a user token as a session', async () => {
    const { portal, token } = await startSession();
    const { reportsAuth } = portal;
    const asUser = await reportsAuth.authenticate(token);
    if (!reportsAuth.isPrincipal(asUser, 'user')) {
      throw new Error('The session cookie does not carry a user token');
    }

    const { token: ofPlugin } = await reportsAuth.getPluginRequestToken({
      onBehalfOf: await reportsAuth.getOwnServiceCredentials(),
      targetPluginId: 'auth',
    });
    const { token: onBehalfOfUser } = await reportsAuth.getPluginRequestToken({
      onBehalfOf: asUser,
      targetPluginId: 'auth',
    });
    const { token: limited } = await reportsAuth.getLimitedUserToken(asUser);

    for (const other of [ofPlugin, onBehalfOfUser, limited]) {
      expect((await portal.reload(other)).status).toBe(401);
    }
    expect((await portal.reload(token)).status).toBe(200);
  });

  it('accepts only the payload that the auth backend signed', async () => {
    const { portal, token } = await startSession();
    const [header, payload, signature] = token.split('.');
    const claims = JSON.parse(Buffer.from(payload, 'base64url').toString());
    const changed = Buffer.from(
      JSON.stringify({ ...claims, exp: claims.exp + 60 }),
    ).toString('base64url');

    const res = await portal.reload([header, changed, signature].join('.'));
    expect(res.status).toBe(401);
  });
});
