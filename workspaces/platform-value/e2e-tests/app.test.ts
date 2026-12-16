import { APIRequestContext, expect, test } from '@playwright/test';

const BACKEND_HEALTH = `${
  process.env.PLAYWRIGHT_URL ?? 'http://localhost:7007'
}/api/platform-value/health`;

async function waitForBackend(request: APIRequestContext) {
  await expect
    .poll(
      async () => {
        const response = await request.get(BACKEND_HEALTH).catch(() => null);
        return response?.status();
      },
      { timeout: 120_000 },
    )
    .toBe(200);
}

test('renders the Adoption Insights page with its Value tab', async ({
  page,
  request,
}) => {
  await waitForBackend(request);
  await page.goto('/adoption-insights');
  await page.getByRole('button', { name: 'Enter' }).click();
  await expect(page.getByRole('tab', { name: 'Value' })).toBeVisible();
});
