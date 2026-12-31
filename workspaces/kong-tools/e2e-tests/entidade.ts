import type { Page } from '@playwright/test';

/** Simulated test entity, with no external service: the catalog returns this entity.
 * The entity page of the new frontend system also requests `/ancestry`. Without a reply in the right format it fails with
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

/** Tab of the entity page: in the new frontend system it is a link. */
export function aba(page: Page, nome: string) {
  return page.getByRole('link', { name: nome, exact: true });
}
