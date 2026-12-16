import { expect, test } from '@playwright/test';
import { entrar } from './entrar';
import { aba as abaDaEntidade, entidadeSimulada } from './entidade';

const shot = (n: string) => `node_modules/.cache/e2e-capturas/gitlab-pipelines-${n}.png`;
const aba = 'ci';

test('GitLab Pipelines: aba de CI e cartão de jobs numa entidade anotada', async ({ page }) => {
  const erros: string[] = [];
  page.on('pageerror', e => erros.push(String(e)));
  await entidadeSimulada(page, {
    'gitlab.com/project-slug': 'grupo/projeto',
    'gitlab.com/jobs': 'Deploy:deploy',
  });
  // Sem GitLab no teste: o backend do plugin responde "Service has not started up yet" e o overlay de erro
  // do servidor de desenvolvimento cobre a página. As chamadas do plugin recebem listas vazias.
  await page.route('**/api/gitlab-pipelines/entities/**', route =>
    route.fulfill({ contentType: 'application/json', body: '[]' }),
  );
  await entrar(page, '/catalog/default/component/example-website');
  await expect(abaDaEntidade(page, 'CI')).toBeVisible({ timeout: 90_000 });
  await page.screenshot({ path: shot('visao-geral') });
  await page.goto(`/catalog/default/component/example-website/${aba}`);
  await expect(page.getByText(/All Pipelines|No Pipeline Data/).first()).toBeVisible({ timeout: 60_000 });
  await page.screenshot({ path: shot('aba-ci') });
  expect(erros).toEqual([]);
});
