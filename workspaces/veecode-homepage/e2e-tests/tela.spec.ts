import { expect, test } from '@playwright/test';
import { entrar } from './entrar';

const shot = (n: string) => `node_modules/.cache/e2e-capturas/veecode-homepage-${n}.png`;

test('Homepage VeeCode em "/": saudação e cartões', async ({ page }) => {
  const erros: string[] = [];
  page.on('pageerror', e => erros.push(String(e)));
  await entrar(page, '/');
  await expect(page.getByText('Welcome back')).toBeVisible({ timeout: 90_000 });
  await expect(page.getByText('Recently Visited').first()).toBeVisible();
  await page.screenshot({ path: shot('inicio') });
  expect(erros).toEqual([]);
});
