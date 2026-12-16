import { expect, test } from '@playwright/test';
import { entrar } from './entrar';
import { aba, entidadeSimulada } from './entidade';

const shot = (n: string) => `node_modules/.cache/e2e-capturas/kong-${n}.png`;

test('Kong: aba Kong numa entidade anotada', async ({ page }) => {
  const erros: string[] = [];
  page.on('pageerror', e => erros.push(String(e)));
  await entidadeSimulada(page, {
    'kong-manager/service-name': 'servico-teste',
    'kong-manager/instance': 'default',
  }, 'example-website', 'service');
  // Sem Kong no teste: o backend do plugin responde com dados simulados (instância, serviço, listas vazias).
  await page.route('**/api/kong-service-manager-backend/**', async route => {
    const url = new URL(route.request().url());
    const p = url.pathname.replace(/^.*\/api\/kong-service-manager-backend/, '');
    let body: unknown = [];
    if (p === '/instances') {
      body = [{ id: 'default', apiBaseUrl: 'http://kong.simulado:8001' }];
    } else if (p.endsWith('/promotion/capabilities')) {
      body = { helm: { available: false, path: '' }, editInCode: false, adapters: [] };
    } else if (/^\/[^/]+\/services\/[^/]+$/.test(p)) {
      body = {
        id: 'svc-1', name: 'servico-teste', protocol: 'http', host: 'servico.simulado', port: 80,
        path: null, retries: 5, connect_timeout: 60000, write_timeout: 60000, read_timeout: 60000,
        enabled: true, created_at: 0, updated_at: 0, tags: [],
      };
    }
    await route.fulfill({ contentType: 'application/json', body: JSON.stringify(body) });
  });
  await entrar(page, '/catalog/default/component/example-website');
  await expect(aba(page, 'Kong')).toBeVisible({ timeout: 90_000 });
  await page.goto('/catalog/default/component/example-website/kong');
  await expect(page.getByRole('tab', { name: 'Service' })).toBeVisible({ timeout: 60_000 });
  await expect(page.getByRole('tab', { name: 'Routes' })).toBeVisible();
  await page.screenshot({ path: shot('aba-kong') });
  expect(erros).toEqual([]);
});
