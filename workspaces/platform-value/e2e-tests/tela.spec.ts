import { expect, test } from '@playwright/test';
import { entrar } from './entrar';

test.use({ actionTimeout: 30_000 });

const shot = (n: string) =>
  `node_modules/.cache/e2e-capturas/platform-value-${n}.png`;

test('platform-value: aba Value com os quatro pilares', async ({ page }) => {
  const erros: string[] = [];
  page.on('pageerror', e => erros.push(String(e)));
  await entrar(page, '/adoption-insights/value');
  await expect(
    page.getByText('What the platform saves, read from the systems'),
  ).toBeVisible({ timeout: 60_000 });
  for (const pilar of ['Time saved', 'Queue avoided', 'Loss avoided'])
    await expect(page.getByText(pilar, { exact: true }).first()).toBeVisible();
  await page.screenshot({ path: shot('value'), fullPage: true });
  expect(erros).toEqual([]);
});

test('platform-value: aba Adoption com a página da Red Hat', async ({
  page,
}) => {
  // Sem o backend do Adoption Insights no teste: as consultas dele respondem vazio.
  await page.route('**/api/adoption-insights/**', route =>
    route.fulfill({ contentType: 'application/json', body: '{"data":[]}' }),
  );
  await entrar(page, '/adoption-insights');
  await expect(page.getByRole('tab', { name: 'Adoption' })).toHaveAttribute(
    'aria-selected',
    'true',
  );
  await expect(
    page.getByRole('heading', { name: 'Active users' }),
  ).toBeVisible({ timeout: 60_000 });
  await expect(
    page.getByText('Adoption Insights is not available'),
  ).toHaveCount(0);
  await page.screenshot({ path: shot('adoption') });
  await page.getByRole('tab', { name: 'Value' }).click();
  await expect(page).toHaveURL(/\/adoption-insights\/value/);
});
