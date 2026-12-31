import type { Page } from '@playwright/test';

/** Waits for the development backend (webServer waits only for the frontend) and signs in as a guest:
 * the `auto` of SignInPage skips the screen only after a previous session. */
export async function entrar(page: Page, caminho: string) {
  if (!process.env.PLAYWRIGHT_URL) {
    // A backend that is up and answers 503 for 30 s will not become ready: a plugin failed to start. The other plugins answer.
    let recusas = 0;
    for (let i = 0; i < 120 && recusas < 15; i++) {
      const status = await page.request
        .get('http://localhost:7007/.backstage/health/v1/readiness')
        .then(r => r.status())
        .catch(() => 0);
      if (status === 200) break;
      if (status === 503) recusas++;
      await page.waitForTimeout(2_000);
    }
    if (recusas >= 15)
      // eslint-disable-next-line no-console
      console.warn('AVISO: backend de desenvolvimento no ar, mas não pronto (503): algum plugin falhou ao iniciar');
  }
  await page.goto(caminho, { timeout: 240_000 });
  const enter = page.getByRole('button', { name: /enter/i });
  await enter.waitFor({ timeout: 120_000 }).catch(() => undefined);
  if (await enter.isVisible().catch(() => false)) {
    await enter.click();
    await page.waitForLoadState('networkidle').catch(() => undefined);
    if (!page.url().includes(caminho)) await page.goto(caminho);
  }
}
