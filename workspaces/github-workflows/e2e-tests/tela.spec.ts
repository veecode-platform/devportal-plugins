import { test, expect } from '@playwright/test';
import { entrar } from './entrar';
import { entidadeSimulada } from './entidade';

// Respostas simuladas do catálogo e do backend: o cartão do GitHub Workflows na visão geral da entidade.
const shot = (n: string) => `node_modules/.cache/e2e-capturas/github-workflows-${n}.png`;

test('GitHub Workflows renders an annotated catalog entity', async ({ page }) => {
  await entidadeSimulada(page, {
    'github.com/project-slug': 'mock-org/mock-repo',
    'github.com/workflows': 'ci.yml',
  });

  await page.route(
    '**/api/github-workflow-backend/workflows**',
    async route => {
      await route.fulfill({
        contentType: 'application/json',
        body: JSON.stringify([
          {
            workflow: {
              id: 1001,
              name: 'CI Build',
              state: 'active',
              url: 'https://github.com/mock-org/mock-repo/actions/workflows/ci.yml',
              path: '.github/workflows/ci.yml',
            },
            latestRun: {
              id: 5001,
              status: 'completed',
              conclusion: 'success',
            },
            parameters: [],
          },
        ]),
      });
    },
  );

  await page.route(
    '**/api/github-workflow-backend/branches**',
    async route => {
      await route.fulfill({
        contentType: 'application/json',
        body: JSON.stringify([
          {
            name: 'main',
            protected: true,
            commit: {
              sha: 'abc1234',
              url: 'https://api.github.com/repos/mock-org/mock-repo/commits/abc1234',
            },
          },
        ]),
      });
    },
  );

  await page.route(
    '**/api/github-workflow-backend/default-branch**',
    async route => {
      await route.fulfill({
        contentType: 'application/json',
        body: JSON.stringify('main'),
      });
    },
  );

  const erros: string[] = [];
  page.on('pageerror', e => erros.push(String(e)));
  await entrar(page, '/catalog/default/component/example-website');

  await expect(page.getByText('Workflows', { exact: true })).toBeVisible({ timeout: 90_000 });
  // O cartão mostra o rótulo encurtado do workflow ("CI", truncateString em WorkFlowItem.tsx), não o nome "CI Build".
  await expect(page.getByText('CI', { exact: true })).toBeVisible();
  await page.screenshot({ path: shot('cartao-visao-geral') });
  expect(erros).toEqual([]);
});
