import { expect, test, type Page } from '@playwright/test';

test.use({ actionTimeout: 30_000 });

const shot = (n: string) => `node_modules/.cache/e2e-capturas/vertigo-theme-${n}.png`;
const fundo = (page: Page, nome: string) =>
  page
    .getByRole('button', { name: nome })
    .evaluate(e => getComputedStyle(e).backgroundColor);

async function abrir(page: Page) {
  await page.goto('/theme', { timeout: 120_000 });
  await expect(
    page.getByRole('heading', { name: 'Vertigo theme harness', exact: true }),
  ).toBeVisible({ timeout: 60_000 });
}

test('Vertigo: tema claro aplicado', async ({ page }) => {
  const erros: string[] = [];
  page.on('pageerror', e => erros.push(String(e)));
  await page.emulateMedia({ colorScheme: 'light' });
  await abrir(page);
  expect(await fundo(page, 'Botão MUI')).toBe('rgb(7, 108, 254)');
  const fonte = await page
    .getByText('Texto no tema ativo.')
    .evaluate(e => getComputedStyle(e).fontFamily);
  expect(fonte).toContain('Geist Sans');
  // the font comes in the plugin package: it counts only if one of its files loaded
  expect(
    await page.evaluate(async () => {
      await document.fonts.ready;
      return [...document.fonts].some(
        f => f.family.includes('Geist Sans') && f.status === 'loaded',
      );
    }),
  ).toBe(true);
  expect(
    await page.evaluate(() =>
      getComputedStyle(document.body).getPropertyValue('--bui-bg-app').trim(),
    ),
  ).toBe('#f3f5f8');
  await page.screenshot({ path: shot('claro') });
  expect(erros).toEqual([]);
});

test('Vertigo: tema escuro pela preferência do sistema', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await abrir(page);
  expect(await fundo(page, 'Botão MUI')).toBe('rgb(77, 148, 255)');
  expect(
    await page.evaluate(() =>
      getComputedStyle(document.body).getPropertyValue('--bui-bg-app').trim(),
    ),
  ).toBe('#101820');
  await page.screenshot({ path: shot('escuro') });
});

test('Vertigo: a escolha já gravada no navegador (id dark) continua valendo', async ({
  page,
}) => {
  await page.emulateMedia({ colorScheme: 'light' });
  await page.addInitScript(() => localStorage.setItem('theme', 'dark'));
  await abrir(page);
  expect(await fundo(page, 'Botão MUI')).toBe('rgb(77, 148, 255)');
});
