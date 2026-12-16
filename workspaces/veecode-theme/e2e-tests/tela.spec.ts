import { expect, test, type Page } from '@playwright/test';

test.use({ actionTimeout: 30_000 });

const shot = (n: string) => `node_modules/.cache/e2e-capturas/veecode-theme-${n}.png`;
const fundo = (page: Page, nome: string) =>
  page
    .getByRole('button', { name: nome })
    .evaluate(e => getComputedStyle(e).backgroundColor);

async function abrir(page: Page) {
  await page.goto('/theme', { timeout: 120_000 });
  await expect(
    page.getByRole('heading', { name: 'VeeCode theme harness', exact: true }),
  ).toBeVisible({ timeout: 60_000 });
}

test('VeeCode: tema claro aplicado', async ({ page }) => {
  const erros: string[] = [];
  page.on('pageerror', e => erros.push(String(e)));
  await page.emulateMedia({ colorScheme: 'light' });
  await abrir(page);
  expect(await fundo(page, 'Botão MUI')).toBe('rgb(0, 133, 122)');
  expect(await fundo(page, 'Botão BUI')).toBe('rgb(0, 133, 122)');
  await page.screenshot({ path: shot('claro') });
  expect(erros).toEqual([]);
});

test('VeeCode: tema escuro pela preferência do sistema', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await abrir(page);
  expect(await fundo(page, 'Botão MUI')).toBe('rgb(46, 200, 182)');
  expect(await fundo(page, 'Botão BUI')).toBe('rgb(46, 200, 182)');
  await page.screenshot({ path: shot('escuro') });
});

test('VeeCode: a escolha já gravada no navegador (id dark) continua valendo', async ({
  page,
}) => {
  await page.emulateMedia({ colorScheme: 'light' });
  await page.addInitScript(() => localStorage.setItem('theme', 'dark'));
  await abrir(page);
  expect(await fundo(page, 'Botão MUI')).toBe('rgb(46, 200, 182)');
});
