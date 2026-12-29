import { expect, test } from '@playwright/test';
import { entrar } from './entrar';

const shot = (n: string) => `node_modules/.cache/e2e-capturas/about-${n}.png`;

test('About: item de menu e página com os dados do backend', async ({ page }) => {
  const erros: string[] = [];
  page.on('pageerror', e => erros.push(String(e)));
  const github: string[] = [];
  page.on('request', q => {
    if (new URL(q.url()).hostname.endsWith('githubusercontent.com'))
      github.push(q.url());
  });
  await entrar(page, '/about');
  await expect(page.getByText('Operating System')).toBeVisible({ timeout: 90_000 });
  await expect(page.getByText('NodeJS Version')).toBeVisible();
  await expect(page.getByRole('tab', { name: 'Support' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'About' }).first()).toBeVisible();
  await expect(page.getByText(/undefined|N\/A/)).toHaveCount(0);
  await page.screenshot({ path: shot('info') });
  await page.getByRole('tab', { name: 'Support' }).click();
  await expect(page).toHaveURL(/\/about\/support$/);
  await page.screenshot({ path: shot('support') });
  expect(erros).toEqual([]);
  expect(github).toEqual([]);
});
