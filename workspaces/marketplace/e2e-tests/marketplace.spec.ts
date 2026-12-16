import { expect, test } from '@playwright/test';
import { entrar } from './entrar';

test('the marketplace route renders in the app harness', async ({ page }) => {
  const erros: string[] = [];
  page.on('pageerror', e => erros.push(String(e)));
  await entrar(page, '/marketplace/catalog');
  await expect(
    page.getByRole('heading', { name: 'Extensions' }).first(),
  ).toBeVisible({ timeout: 90_000 });
  await page.screenshot({
    path: 'node_modules/.cache/e2e-capturas/marketplace-catalogo.png',
  });
  expect(erros).toEqual([]);
});
