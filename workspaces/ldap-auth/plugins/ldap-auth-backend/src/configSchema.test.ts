import { loadConfigSchema } from '@backstage/config-loader';
import { resolve } from 'path';

const options = {
  adminDn: 'cn=admin,dc=example,dc=org',
  adminPassword: 'admin-password',
  ldapOpts: { url: 'ldaps://ldap.example.org' },
};
const cookies = { secure: false, field: 'portal-session' };

jest.setTimeout(60_000);

describe('configuration schema', () => {
  it.each([
    {
      shape: 'without an environment',
      ldap: {
        note: 'any other value',
        cookies,
        ldapAuthenticationOptions: options,
      },
      secrets: {
        ldapAuthenticationOptions: { adminPassword: 'admin-password' },
      },
    },
    {
      shape: 'with environments',
      ldap: {
        development: { cookies, ldapAuthenticationOptions: options },
        production: { ldapAuthenticationOptions: options },
      },
      secrets: {
        development: {
          ldapAuthenticationOptions: { adminPassword: 'admin-password' },
        },
        production: {
          ldapAuthenticationOptions: { adminPassword: 'admin-password' },
        },
      },
    },
    {
      shape: 'without an admin account',
      ldap: { ldapAuthenticationOptions: { ldapOpts: options.ldapOpts } },
      secrets: undefined,
    },
  ])(
    'marks only adminPassword as a secret $shape',
    async ({ ldap, secrets }) => {
      const schema = await loadConfigSchema({
        dependencies: [],
        packagePaths: [resolve(__dirname, '../package.json')],
      });
      const [visible] = schema.process(
        [
          {
            context: 'app-config.yaml',
            data: {
              app: { baseUrl: 'https://portal.example.org' },
              backend: {
                baseUrl: 'https://portal.example.org',
                listen: ':7007',
                database: { client: 'better-sqlite3', connection: ':memory:' },
              },
              auth: { providers: { ldap } },
            },
          },
        ],
        { visibility: ['secret'] },
      );
      const { auth } = visible.data as any;
      expect(auth?.providers?.ldap).toEqual(secrets);
    },
  );
});
