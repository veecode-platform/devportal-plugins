import { BackstageCredentials } from '@backstage/backend-plugin-api';
import {
  ANNOTATION_LOCATION,
  ANNOTATION_SOURCE_LOCATION,
  DEFAULT_NAMESPACE,
  parseEntityRef,
  stringifyEntityRef,
} from '@backstage/catalog-model';
import { InputError, NotFoundError } from '@backstage/errors';
import { ScmIntegrationRegistry } from '@backstage/integration';
import { CatalogService } from '@backstage/plugin-catalog-node';
import { GITLAB_PROJECT_SLUG_ANNOTATION } from '@veecode-platform/gitlab-pipelines-common';

export interface ResolvedEntity {
  entityRef: string;
  host: string;
  projectSlug: string;
  /** Undefined when the entity names no owner. Only the ownership check needs one. */
  ownerRef?: string;
}

// The GitLab of the catalog address, or else the only one with a token. Between
// several nothing says which one has the project, so none is chosen.
function resolveHost(
  integrations: ScmIntegrationRegistry,
  location: string | undefined,
  entityRef: string,
  projectSlug: string,
): string {
  const { gitlab } = integrations;
  const addressed = location?.startsWith('url:')
    ? gitlab.byUrl(location.slice(4))
    : undefined;
  if (addressed) return addressed.config.host;

  const hosts = new Set(
    gitlab
      .list()
      .filter(({ config }) => config.token)
      .map(({ config }) => config.host),
  );
  if (hosts.size === 0) {
    throw new NotFoundError(
      'No GitLab integration has a token: set integrations.gitlab[].token',
    );
  }
  if (hosts.size > 1) {
    throw new InputError(
      `Entity ${entityRef} does not say which GitLab has ${projectSlug}: set ${ANNOTATION_SOURCE_LOCATION} to the address of the repository, such as url:https://<GitLab host>/${projectSlug}`,
    );
  }
  return [...hosts][0];
}

export async function resolveEntity(
  catalog: CatalogService,
  credentials: BackstageCredentials,
  params: { namespace: string; kind: string; name: string },
  integrations: ScmIntegrationRegistry,
): Promise<ResolvedEntity> {
  const entityRef = stringifyEntityRef({
    kind: params.kind,
    namespace: params.namespace,
    name: params.name,
  });
  const entity = await catalog.getEntityByRef(entityRef, { credentials });
  if (!entity) throw new NotFoundError(`Entity ${entityRef} not found`);

  const annotations = entity.metadata.annotations ?? {};
  const projectSlug = annotations[GITLAB_PROJECT_SLUG_ANNOTATION];
  if (!projectSlug)
    throw new InputError(
      `Entity ${entityRef} has no ${GITLAB_PROJECT_SLUG_ANNOTATION} annotation`,
    );

  const owner = (entity.spec as any)?.owner;
  // The catalog reads an owner without a namespace as one of the entity's own
  // namespace, so the ownership check has to do the same.
  const ownerRef =
    typeof owner === 'string' && owner
      ? stringifyEntityRef(
          parseEntityRef(owner, {
            defaultKind: 'group',
            defaultNamespace: entity.metadata.namespace ?? DEFAULT_NAMESPACE,
          }),
        )
      : undefined;

  const location =
    annotations[ANNOTATION_SOURCE_LOCATION] ?? annotations[ANNOTATION_LOCATION];
  const host = resolveHost(integrations, location, entityRef, projectSlug);
  return { entityRef, host, projectSlug, ownerRef };
}
