import { expect, test } from '@playwright/test';
import { entrar } from './entrar';

test.use({ actionTimeout: 30_000 });

const shot = (n: string) =>
  `node_modules/.cache/e2e-capturas/global-header-${n}.png`;

test('global-header: cabeçalho com os itens, logo da VeeCode no lugar do da Red Hat', async ({
  page,
}) => {
  const erros: string[] = [];
  page.on('pageerror', e => erros.push(String(e)));
  await entrar(page, '/catalog');
  const cabecalho = page.locator('#global-header');
  await expect(cabecalho).toBeVisible({ timeout: 60_000 });
  // Only one logo, and it is ours.
  await expect(
    cabecalho.getByTestId('global-header-company-logo'),
  ).toHaveCount(1);
  await expect(
    cabecalho.getByRole('img', { name: 'Company logo' }),
  ).toBeVisible();
  await expect(cabecalho.getByPlaceholder('Search...')).toBeVisible();
  for (const nome of ['Self-service', 'Notifications'])
    await expect(cabecalho.getByRole('link', { name: nome })).toBeVisible();
  await expect(cabecalho.getByRole('button', { name: 'Theme' })).toBeVisible();
  await page.screenshot({ path: shot('itens') });
  expect(erros).toEqual([]);
});

test('global-header: botão de tema alterna entre claro e escuro', async ({
  page,
}) => {
  await entrar(page, '/catalog');
  const botao = page
    .locator('#global-header')
    .getByRole('button', { name: 'Theme' });
  await expect(botao).toBeVisible({ timeout: 60_000 });
  const tema = () =>
    page.evaluate(() => document.body.getAttribute('data-theme-mode'));
  await expect.poll(tema).toBe('light');
  await botao.click();
  await expect.poll(tema).toBe('dark');
  await page.screenshot({ path: shot('escuro') });
  await botao.click();
  await expect.poll(tema).toBe('light');
});
