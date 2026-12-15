import { expect, test } from '@playwright/test';

test('renders the Adoption Insights page with its Value tab', async ({
  page,
}) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Enter' }).click();
  await page.goto('/adoption-insights');
  await expect(page.getByRole('tab', { name: 'Value' })).toBeVisible();
});
