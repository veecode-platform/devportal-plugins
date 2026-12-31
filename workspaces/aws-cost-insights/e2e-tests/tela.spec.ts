import { expect, Page, test } from '@playwright/test';
import { aba } from './entidade';
import { entrar } from './entrar';

const shot = (name: string) =>
  `node_modules/.cache/e2e-capturas/aws-cost-insights-${name}.png`;

const ok = (amount: number) => ({ status: 'ok', amount });
const lines = { clusterDirect: 10, idle: 4, database: 7, files: 0.5 };
const amounts = Object.fromEntries(
  Object.entries(lines).map(([key, amount]) => [key, ok(amount)]),
);
const none = Object.fromEntries(Object.keys(lines).map(key => [key, ok(0)]));

// Only the entity of an app, a System by default, has the cost of the month.
const app = {
  apiVersion: 'backstage.io/v1alpha1',
  kind: 'System',
  metadata: {
    name: 'sample-app',
    namespace: 'default',
    uid: 'uid-sample-app',
    annotations: { 'backstage.io/kubernetes-label-selector': 'app=sample-app' },
  },
  spec: { owner: 'group:default/admins' },
  relations: [],
};

const table = (month: string | null) => ({
  month,
  currency: 'USD',
  bill: 30,
  rows: [
    {
      app: 'sample-app',
      amounts,
      databaseAndFiles: 7.5,
      total: 21.5,
      database: null,
    },
  ],
  platform: { services: ok(5), sharedAws: ok(2), total: 7 },
  unassigned: { amounts: none, databaseAndFiles: 0, total: 1.5 },
  databaseServer: null,
});

const appCost = (month: string | null) => ({
  app: 'sample-app',
  month,
  currency: 'USD',
  lines: Object.entries(lines).map(([key, amount]) => ({
    key,
    label: key,
    source: key === 'clusterDirect' || key === 'idle' ? 'opencost' : 'aws-bill',
    split: 'usage',
    ...ok(amount),
  })),
  databaseAndFiles: 7.5,
  total: 21.5,
  database: null,
});

function answer(url: URL): { status?: number; json: unknown } {
  const month = url.searchParams.get('month');
  if (url.pathname.includes('/cluster-cost/')) {
    return {
      status: 503,
      json: {
        error: 'cluster cost is not configured on this portal',
        code: 'opencost-not-configured',
      },
    };
  }
  if (url.pathname.endsWith('/cost-per-app/bill')) {
    const date = url.searchParams.get('from');
    return { json: { days: [{ date, services: { 'Amazon EC2': 30 } }] } };
  }
  if (url.pathname.includes('/cost-per-app/entity/')) {
    return { json: appCost(month) };
  }
  if (url.pathname.endsWith('/projects')) return { json: { projects: [] } };
  return { json: table(month) };
}

// There is no AWS account and no cluster here, so the backend is simulated.
async function simulate(page: Page) {
  await page.route('**/api/cost-insights-aws/v1/**', route =>
    route.fulfill(answer(new URL(route.request().url()))),
  );
  await page.route('**/api/catalog/entities/by-name/system/default/**', route =>
    route.fulfill({
      json: route.request().url().split('?')[0].endsWith('/ancestry')
        ? {
            rootEntityRef: 'system:default/sample-app',
            items: [{ entity: app, parentEntityRefs: [] }],
          }
        : app,
    }),
  );
}

const TABS = [
  { id: 'overview', name: 'Overview', shows: 'Last 6 months' },
  { id: 'apps', name: 'Applications', shows: 'sample-app' },
  {
    id: 'infrastructure',
    name: 'Cluster and database',
    shows: 'In-cluster spend yesterday',
  },
  { id: 'bill', name: 'AWS bill', shows: 'By service' },
];
const heading = (page: Page, name: string) =>
  page.getByRole('heading', { name, exact: true }).first();

test('the cost page has four tabs, each with its own address', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(String(error)));
  await simulate(page);

  await entrar(page, '/cost-insights');
  await expect(heading(page, 'Last 6 months')).toBeVisible({ timeout: 90_000 });

  for (const { id, name, shows } of TABS.slice(1)) {
    await page.getByRole('tab', { name, exact: true }).click();
    await expect(page).toHaveURL(new RegExp(`[?&]tab=${id}(&|$)`));
    await expect(heading(page, shows)).toBeVisible();
  }

  await page.goBack();
  await expect(page).toHaveURL(/[?&]tab=infrastructure(&|$)/);
  await expect(heading(page, 'In-cluster spend yesterday')).toBeVisible();

  for (const { id, name, shows } of TABS) {
    await page.goto(`/cost-insights?tab=${id}`);
    await expect(heading(page, shows)).toBeVisible({ timeout: 60_000 });
    await expect(page.getByRole('tab', { name, exact: true })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    await page.screenshot({ path: shot(id) });
  }
  expect(errors).toEqual([]);
});

test('the cluster card names the setting that has no value', async ({
  page,
}) => {
  await simulate(page);

  await entrar(page, '/cost-insights?tab=infrastructure');

  await expect(
    page.getByText(/aws\.costInsights\.opencost\.baseUrl/),
  ).toBeVisible({ timeout: 90_000 });
});

test('the Costs tab of an app shows its month', async ({ page }) => {
  await simulate(page);

  await entrar(page, '/catalog/default/system/sample-app/costs');

  await expect(aba(page, 'AWS Cost Insights')).toBeVisible({ timeout: 90_000 });
  await expect(heading(page, 'Cost of sample-app')).toBeVisible({
    timeout: 60_000,
  });
  await expect(page.getByText('$21.50').first()).toBeVisible();
  await page.screenshot({ path: shot('costs-tab') });
});
