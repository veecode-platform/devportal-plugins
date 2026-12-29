import { expect, test } from '@playwright/test';

test('renders the scaffolded frontend plugin', async ({ page }) => {
  await page.goto('/');
  if (process.env.PLAYWRIGHT_URL) {
    await page.getByRole('button', { name: 'Enter' }).click();
  }
  await page
    .getByRole('link', { name: '{{title}}', exact: true })
    .first()
    .click({ timeout: 30_000 });
  await expect(
    page.getByRole('heading', { name: 'Welcome to {{name}}!' }),
  ).toBeVisible();
});
