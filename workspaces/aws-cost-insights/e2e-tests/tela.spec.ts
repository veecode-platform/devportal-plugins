import { expect, test } from '@playwright/test';
import { entrar } from './entrar';
import { aba } from './entidade';

const shot = (n: string) =>
  `node_modules/.cache/e2e-capturas/aws-cost-insights-${n}.png`;

const ok = (amount: number) => ({ status: 'ok', amount });
const valores = { clusterDirect: 10, idle: 4, database: 7, files: 0.5 };
const linhas = Object.entries(valores).map(([key, amount]) => ({
  key,
  label: key,
  source: key === 'clusterDirect' || key === 'idle' ? 'opencost' : 'aws-bill',
  split: 'usage',
  ...ok(amount),
}));
const amounts = Object.fromEntries(
  Object.entries(valores).map(([key, amount]) => [key, ok(amount)]),
);

// O sistema (System) é a aplicação de negócio: só ele tem o cartão do custo do mês.
const app = {
  apiVersion: 'backstage.io/v1alpha1',
  kind: 'System',
  metadata: {
    name: 'app-exemplo',
    namespace: 'default',
    uid: 'uid-app-exemplo',
    annotations: { 'backstage.io/kubernetes-label-selector': 'app=app-exemplo' },
  },
  spec: { owner: 'group:default/admins' },
  relations: [],
};

test('AWS Cost Insights: custo por aplicação na página e na aba da entidade', async ({
  page,
}) => {
  const erros: string[] = [];
  page.on('pageerror', e => erros.push(String(e)));

  // Sem conta da AWS nem cluster no teste: o custo por aplicação e a entidade são simulados.
  await page.route('**/api/cost-insights-aws/v1/cost-per-app**', route => {
    const url = new URL(route.request().url());
    const month = url.searchParams.get('month');
    const json = url.pathname.includes('/entity/')
      ? {
          app: 'app-exemplo',
          month,
          currency: 'USD',
          lines: linhas,
          databaseAndFiles: 7.5,
          total: 21.5,
          database: null,
        }
      : {
          month,
          currency: 'USD',
          bill: 30,
          rows: [
            {
              app: 'app-exemplo',
              amounts,
              databaseAndFiles: 7.5,
              total: 21.5,
              database: null,
            },
          ],
          platform: { services: ok(5), sharedAws: ok(2), total: 7 },
          unassigned: {
            amounts: {
              clusterDirect: ok(0),
              idle: ok(0),
              database: ok(0),
              files: ok(0),
            },
            databaseAndFiles: 0,
            total: 1.5,
          },
          databaseServer: null,
        };
    return route.fulfill({ json });
  });
  await page.route(
    '**/api/catalog/entities/by-name/system/default/**',
    route =>
      route.fulfill({
        json: route.request().url().split('?')[0].endsWith('/ancestry')
          ? {
              rootEntityRef: 'system:default/app-exemplo',
              items: [{ entity: app, parentEntityRefs: [] }],
            }
          : app,
      }),
  );

  await entrar(page, '/cost-insights');
  // O título também é o item do menu lateral: a prova é o subtítulo, que só a página desenha.
  await expect(
    page.getByText(
      'AWS cloud infrastructure and platform cluster workload financial overview',
    ),
  ).toBeVisible({ timeout: 90_000 });
  await expect(page.getByText('Cost per application')).toBeVisible();
  await expect(page.getByText('app-exemplo').first()).toBeVisible();
  await page.screenshot({ path: shot('pagina') });

  await page.goto('/catalog/default/system/app-exemplo/costs');
  await expect(aba(page, 'AWS Cost Insights')).toBeVisible({ timeout: 60_000 });
  await expect(page.getByText('Cost of app-exemplo')).toBeVisible({
    timeout: 60_000,
  });
  await expect(page.getByText('$21.50').first()).toBeVisible();
  await expect(page.getByText('Technical details')).toBeVisible();
  await page.screenshot({ path: shot('aba-costs') });
  expect(erros).toEqual([]);
});
