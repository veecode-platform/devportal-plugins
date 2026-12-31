import { expect, test } from '@playwright/test';
import { entrar } from './entrar';

const shot = (n: string) => `node_modules/.cache/e2e-capturas/marketplace-pending-${n}.png`;

// The button appears only with a pending change in the Marketplace backend. With nothing installed, the proof is that
// the mounted component requests /api/extensions/pending-changes and the page stays free of errors.
test('pending-changes: componente montado consulta o backend', async ({ page }) => {
  const erros: string[] = [];
  page.on('pageerror', e => erros.push(String(e)));
  const consulta = page.waitForResponse(r => r.url().includes('/api/extensions/pending-changes'), {
    timeout: 180_000,
  });
  await entrar(page, '/catalog');
  const r = await consulta;
  expect(r.status()).toBeLessThan(500);
  await page.screenshot({ path: shot('cabecalho') });
  expect(erros).toEqual([]);
});
