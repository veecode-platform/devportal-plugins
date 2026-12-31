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
  // No Kong in the test: the plugin backend answers with simulated data (instance, service, empty lists).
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

test('Kong: campo KongInstancePicker num template', async ({ page }) => {
  const erros: string[] = [];
  page.on('pageerror', e => erros.push(String(e)));
  // Test template with this field only; the instances come from the workspace backend (kong.instances in app-config.yaml).
  await page.route('**/api/scaffolder/v2/templates/**/parameter-schema', route =>
    route.fulfill({
      contentType: 'application/json',
      body: JSON.stringify({
        title: 'Template de teste',
        steps: [
          {
            title: 'Kong',
            schema: {
              required: ['kongInstance'],
              properties: {
                kongInstance: {
                  title: 'Kong Instance',
                  type: 'string',
                  description: 'Select the Kong gateway instance to deploy to',
                  'ui:field': 'KongInstancePicker',
                },
              },
            },
          },
        ],
      }),
    }),
  );
  await entrar(page, '/create/templates/default/kong-gateway-from-openapi');
  const campo = page.getByRole('combobox', { name: 'Kong Instance' });
  await expect(campo).toBeVisible({ timeout: 60_000 });
  await campo.click();
  await expect(page.getByRole('option', { name: /^default/ })).toBeVisible();
  await page.screenshot({ path: shot('campo') });
  await page.getByRole('option', { name: /^another/ }).click();
  await page.getByRole('button', { name: 'Review' }).click();
  await expect(page.getByText('another', { exact: true })).toBeVisible();
  expect(erros).toEqual([]);
});
