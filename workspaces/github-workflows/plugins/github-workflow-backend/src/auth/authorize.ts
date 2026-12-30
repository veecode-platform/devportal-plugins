import {
  HttpAuthService,
  PermissionsService,
} from '@backstage/backend-plugin-api';
import { NotAllowedError } from '@backstage/errors';
import { CatalogService } from '@backstage/plugin-catalog-node';
import {
  AuthorizeResult,
  BasicPermission,
} from '@backstage/plugin-permission-common';
import express from 'express';
import { findRepository, Repository } from '../entity/findRepository';

export type Authorize = (
  req: express.Request,
  permission: BasicPermission,
  repository: Repository,
) => Promise<Repository>;

export function createAuthorizer(deps: {
  httpAuth: HttpAuthService;
  permissions: PermissionsService;
  catalog: CatalogService;
}): Authorize {
  return async (req, permission, repository) => {
    const credentials = await deps.httpAuth.credentials(req);

    const [decision] = await deps.permissions.authorize([{ permission }], {
      credentials,
    });
    if (decision.result !== AuthorizeResult.ALLOW) {
      throw new NotAllowedError(`Not allowed: ${permission.name}`);
    }

    const found = await findRepository(deps.catalog, credentials, repository);
    if (!found) {
      throw new NotAllowedError(
        `Not allowed: no catalog entity that you can see points to ${repository.hostname}/${repository.githubRepoSlug}`,
      );
    }
    return found;
  };
}
