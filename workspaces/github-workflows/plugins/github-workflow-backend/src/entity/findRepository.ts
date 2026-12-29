import { BackstageCredentials } from '@backstage/backend-plugin-api';
import {
  ANNOTATION_LOCATION,
  ANNOTATION_SOURCE_LOCATION,
  Entity,
} from '@backstage/catalog-model';
import { CatalogService } from '@backstage/plugin-catalog-node';
import gitUrlParse from 'git-url-parse';

const PROJECT_SLUG_ANNOTATION = 'github.com/project-slug';

export interface Repository {
  hostname: string;
  githubRepoSlug: string;
}

// Same rule as useEntityAnnotations in the frontend, which sends this host.
function getHostname(entity: Entity): string | undefined {
  const annotations = entity.metadata.annotations ?? {};
  const location =
    annotations[ANNOTATION_SOURCE_LOCATION] ?? annotations[ANNOTATION_LOCATION];
  if (!location?.startsWith('url:')) return 'github.com';
  try {
    return gitUrlParse(location.slice(4)).resource;
  } catch {
    return undefined;
  }
}

const isSame = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

/**
 * Finds the repository among the catalog entities that the caller can see.
 */
export async function findRepository(
  catalog: CatalogService,
  credentials: BackstageCredentials,
  repository: Repository,
): Promise<Repository | undefined> {
  const pages = catalog.streamEntities(
    {
      filter: {
        [`metadata.annotations.${PROJECT_SLUG_ANNOTATION}`]:
          repository.githubRepoSlug,
      },
      fields: ['metadata.annotations'],
    },
    { credentials },
  );

  for await (const entities of pages) {
    for (const entity of entities) {
      const hostname = getHostname(entity);
      const githubRepoSlug =
        entity.metadata.annotations?.[PROJECT_SLUG_ANNOTATION];
      if (
        hostname &&
        githubRepoSlug &&
        isSame(hostname, repository.hostname) &&
        isSame(githubRepoSlug, repository.githubRepoSlug)
      ) {
        return { hostname, githubRepoSlug };
      }
    }
  }
  return undefined;
}
