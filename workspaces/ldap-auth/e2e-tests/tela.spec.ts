import { expect, test, type Page } from '@playwright/test';

test.use({ actionTimeout: 30_000 });

const shot = (n: string) => `node_modules/.cache/e2e-capturas/ldap-${n}.png`;

const b64 = (v: object) => Buffer.from(JSON.stringify(v)).toString('base64url');
const token = `${b64({ alg: 'none' })}.${b64({
  exp: Math.floor(Date.now() / 1000) + 3600,
})}.x`;
const userEntityRef = 'user:default/jsmith';

/** Simulated backend: LDAP accepts only jsmith/senha-certa; the catalog answers empty, and every permission is granted. */
async function simularBackend(page: Page) {
  await page.route('http://localhost:7007/**', async route => {
    const pedido = route.request();
    const caminho = new URL(pedido.url()).pathname;
    const responder = (body: unknown, status = 200) =>
      route.fulfill({
        status,
        contentType: 'application/json',
        body: JSON.stringify(body),
        headers: {
          'access-control-allow-origin': 'http://localhost:3000',
          'access-control-allow-credentials': 'true',
          'access-control-allow-headers':
            'authorization, content-type, x-requested-with',
        },
      });
    if (pedido.method() === 'OPTIONS') return responder({});
    if (caminho === '/api/auth/ldap/refresh') {
      const dados = JSON.parse(pedido.postData() || '{}');
      return dados.username === 'jsmith' && dados.password === 'senha-certa'
        ? responder({
            profile: { displayName: 'John Smith' },
            backstageIdentity: {
              token,
              identity: {
                type: 'user',
                userEntityRef,
                ownershipEntityRefs: [userEntityRef],
              },
            },
          })
        : responder({ error: { name: 'AuthenticationError' } }, 401);
    }
    if (caminho === '/api/permission/authorize') {
      const { items } = JSON.parse(pedido.postData() || '{"items":[]}');
      return responder({
        items: items.map((i: { id: string }) => ({
          id: i.id,
          result: 'ALLOW',
        })),
      });
    }
    if (caminho.endsWith('/entity-facets')) return responder({ facets: {} });
    return responder({ items: [], totalItems: 0, pageInfo: {} });
  });
}

async function abrirEntrada(page: Page) {
  await simularBackend(page);
  await page.goto('/catalog', { timeout: 120_000 });
  await expect(page.getByRole('textbox', { name: 'LDAP Name' })).toBeVisible({
    timeout: 60_000,
  });
}

test('LDAP: página de entrada aparece no lugar do portal', async ({ page }) => {
  await abrirEntrada(page);
  await expect(page.getByLabel('Password', { exact: false })).toBeVisible();
  await expect(page.getByRole('alert')).toHaveCount(0);
  await expect(
    page.getByRole('button', { name: 'Login', exact: true }),
  ).toBeVisible();
  await expect(page.getByRole('link', { name: 'Catalog' })).toHaveCount(0);
  await page.screenshot({ path: shot('entrada') });
});

test('LDAP: senha errada mantém na entrada, senha certa abre o portal', async ({
  page,
}) => {
  await abrirEntrada(page);
  await page.getByRole('textbox', { name: 'LDAP Name' }).fill('jsmith');
  await page.getByLabel('Password', { exact: false }).fill('senha-errada');
  await page.getByRole('button', { name: 'Login', exact: true }).click();
  await expect(
    page.getByRole('textbox', { name: 'LDAP Name' }),
  ).toHaveAttribute('aria-invalid', 'true');
  await expect(page.getByRole('alert')).toContainText('Sign-in failed');
  await expect(page.getByRole('textbox', { name: 'LDAP Name' })).toHaveValue(
    'jsmith',
  );
  await page.screenshot({ path: shot('recusado') });

  await page.getByRole('textbox', { name: 'LDAP Name' }).fill('jsmith');
  await page.getByLabel('Password', { exact: false }).fill('senha-certa');
  await page.getByRole('button', { name: 'Login', exact: true }).click();
  await expect(page.getByRole('link', { name: 'Catalog' })).toBeVisible();
  await expect(page.getByRole('textbox', { name: 'LDAP Name' })).toHaveCount(0);
  await page.screenshot({ path: shot('portal') });
});
