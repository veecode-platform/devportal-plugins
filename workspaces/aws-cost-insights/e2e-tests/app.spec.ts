import { expect, test } from '@playwright/test';
import { entrar } from './entrar';

test('the AWS Cost Insights app harness reaches the catalog route', async ({
  page,
}) => {
  await entrar(page, '/catalog');
  await expect(page.locator('body')).toContainText('Catalog', { timeout: 90_000 });
});
