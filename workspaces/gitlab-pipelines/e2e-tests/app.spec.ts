import { expect, test } from '@playwright/test';
import { entrar } from './entrar';

test('the GitLab Pipelines app harness reaches the catalog route', async ({
  page,
}) => {
  await entrar(page, process.env.PLAYWRIGHT_URL ? '/catalog' : '/');
  // O catálogo acrescenta ?filters[...] à URL depois de carregar.
  await expect(page).toHaveURL(/\/catalog(\?.*)?$/, { timeout: 60_000 });
  await expect(page.locator('body')).toContainText('Catalog', { timeout: 90_000 });
});
