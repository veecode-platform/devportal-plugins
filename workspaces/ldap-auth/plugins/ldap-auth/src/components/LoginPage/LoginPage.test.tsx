import { discoveryApiRef, IdentityApi } from '@backstage/core-plugin-api';
import { renderInTestApp, TestApiProvider } from '@backstage/test-utils';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { LdapSignInPage, LdapSignInPageProps } from './LoginPage';

const tokenThatExpiresIn = (minutes: number) =>
  [
    'header',
    btoa(JSON.stringify({ exp: Math.floor(Date.now() / 1000) + minutes * 60 })),
    'signature',
  ].join('.');

const session = (minutes = 60) =>
  new Response(
    JSON.stringify({
      profile: { displayName: 'Ann' },
      backstageIdentity: {
        token: tokenThatExpiresIn(minutes),
        identity: {
          type: 'user',
          userEntityRef: 'user:default/ann',
          ownershipEntityRefs: [],
        },
      },
    }),
    { status: 200, headers: { 'Content-Type': 'application/json' } },
  );
const refused = () => new Response('{}', { status: 401 });

jest.setTimeout(30_000);

describe('LdapSignInPage', () => {
  const fetchMock = jest.fn<Promise<Response>, [string, RequestInit]>();
  const originalFetch = global.fetch;

  beforeEach(() => {
    fetchMock.mockReset();
    global.fetch = fetchMock as typeof fetch;
  });

  afterAll(() => {
    global.fetch = originalFetch;
  });

  const sent = (path: string) =>
    fetchMock.mock.calls
      .filter(([url]) => url === `http://portal.example.org/api/auth/${path}`)
      .map(([, { body }]) => body && JSON.parse(String(body)));

  async function openPage(options?: LdapSignInPageProps['options']) {
    const onSignInSuccess = jest.fn<void, [IdentityApi]>();
    await renderInTestApp(
      <TestApiProvider
        apis={[
          [
            discoveryApiRef,
            {
              getBaseUrl: async id => `http://portal.example.org/api/${id}`,
            },
          ],
        ]}
      >
        <LdapSignInPage
          provider="ldap"
          onSignInSuccess={onSignInSuccess}
          options={options}
        />
      </TestApiProvider>,
    );
    return { onSignInSuccess };
  }

  async function submit(username: string, password: string) {
    const button = await screen.findByRole('button', { name: 'Login' });
    if (username) {
      await userEvent.type(screen.getByLabelText(/LDAP Name/), username);
    }
    if (password) {
      await userEvent.type(screen.getByLabelText(/Password/), password);
    }
    await userEvent.click(button);
  }

  it.each([
    { username: 'ann', password: 'correct horse battery' },
    { username: 'ann', password: ' x ' },
    { username: 'ann smith', password: ' ' },
    { username: `${'long-name-'.repeat(5)}@example.org`, password: 'x' },
  ])('sends the user and the password as typed: %p', async credentials => {
    fetchMock.mockImplementation(async (_url, { body }) =>
      body ? session() : refused(),
    );
    const { onSignInSuccess } = await openPage();
    await submit(credentials.username, credentials.password);

    await waitFor(() => expect(onSignInSuccess).toHaveBeenCalled());
    expect(sent('ldap/refresh')).toEqual([undefined, credentials]);
  });

  it.each([
    { username: '', password: 'correct horse battery' },
    { username: '  ', password: 'correct horse battery' },
    { username: 'ann', password: '' },
  ])('asks for both fields: %p', async ({ username, password }) => {
    fetchMock.mockImplementation(async () => refused());
    await openPage();
    await submit(username, password);

    expect(sent('ldap/refresh')).toEqual([undefined]);
  });

  it('applies the rules given in the options', async () => {
    fetchMock.mockImplementation(async () => refused());
    await openPage({ validateUsername: name => name.startsWith('u') });
    await submit('ann', 'correct horse battery');

    expect(sent('ldap/refresh')).toEqual([undefined]);
  });

  it('restores the session without showing the form', async () => {
    fetchMock.mockImplementation(async () => session());
    const { onSignInSuccess } = await openPage();

    await waitFor(() => expect(onSignInSuccess).toHaveBeenCalled());
    expect(sent('ldap/refresh')).toEqual([undefined]);
    expect(screen.queryByRole('button', { name: 'Login' })).toBeNull();
  });

  it.each([{ minutes: 60 }, { minutes: 4 }])(
    'ends the session on a sign-out, $minutes minutes before its token expires',
    async ({ minutes }) => {
      fetchMock.mockImplementation(async (_url, { signal }) => {
        if (signal?.aborted) throw new Error('The request was aborted');
        return session(minutes);
      });
      const { onSignInSuccess } = await openPage();
      await waitFor(() => expect(onSignInSuccess).toHaveBeenCalled());

      const [identityApi] = onSignInSuccess.mock.calls[0];
      await identityApi.signOut();
      expect(sent('ldap/logout')).toHaveLength(1);
    },
  );
});
