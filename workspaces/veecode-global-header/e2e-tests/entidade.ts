import type { Page } from '@playwright/test';

/** Entidade de teste simulada (sem serviço externo): o catálogo devolve esta entidade.
 * A página da entidade no NFS também pede `/ancestry`; sem resposta no formato certo ela cai com
 * "Cannot read properties of undefined (reading 'map')" (EntityProcessingErrorsPanel). */
export function entidade(annotations: Record<string, string>, name = 'example-website', tipo = 'website') {
  return {
    apiVersion: 'backstage.io/v1alpha1',
    kind: 'Component',
    metadata: { name, namespace: 'default', uid: `uid-${name}`, annotations },
    spec: { type: tipo, lifecycle: 'experimental', owner: 'group:default/admins' },
    relations: [],
  };
}

export async function entidadeSimulada(
  page: Page,
  annotations: Record<string, string>,
  name = 'example-website',
  tipo = 'website',
) {
  const e = entidade(annotations, name, tipo);
  await page.route('**/api/catalog/entities/by-name/component/default/**', route => {
    const body = route.request().url().split('?')[0].endsWith('/ancestry')
      ? { rootEntityRef: `component:default/${name}`, items: [{ entity: e, parentEntityRefs: [] }] }
      : e;
    return route.fulfill({ contentType: 'application/json', body: JSON.stringify(body) });
  });
}

/** Aba da página da entidade: no front-end novo é um link. */
export function aba(page: Page, nome: string) {
  return page.getByRole('link', { name: nome, exact: true });
}
