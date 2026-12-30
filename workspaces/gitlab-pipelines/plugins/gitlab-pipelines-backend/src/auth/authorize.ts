import {
  BackstageCredentials,
  HttpAuthService,
  PermissionsService,
  UserInfoService,
} from '@backstage/backend-plugin-api';
import { InputError, NotAllowedError } from '@backstage/errors';
import { ScmIntegrationRegistry } from '@backstage/integration';
import { CatalogService } from '@backstage/plugin-catalog-node';
import {
  AuthorizeResult,
  ResourcePermission,
} from '@backstage/plugin-permission-common';
import {
  gitlabPipelineReadAllPermission,
  gitlabPipelineReadPermission,
} from '@veecode-platform/gitlab-pipelines-common';
import express from 'express';
import { ResolvedEntity, resolveEntity } from '../entity/resolveEntity';

export interface AuthorizedContext extends ResolvedEntity {
  userEntityRef: string;
}

export interface AuthorizerDeps {
  httpAuth: HttpAuthService;
  userInfo: UserInfoService;
  permissions: PermissionsService;
  catalog: CatalogService;
  integrations: ScmIntegrationRegistry;
  // The root config's permission.enabled. With the framework off, the
  // permissions service answers ALLOW to everything, so the read-all grant is
  // not evaluated and only the owner reads.
  permissionsEnabled: boolean;
  // gitlabPipelines.readAll. A policy that allows everything answers ALLOW for
  // the read-all grant too, and nothing in that answer tells the two apart, so
  // the grant is evaluated only when this is on.
  readAll: boolean;
}

export function createAuthorizer(deps: AuthorizerDeps) {
  const {
    httpAuth,
    userInfo,
    permissions,
    catalog,
    permissionsEnabled,
    readAll,
  } = deps;

  // (a) user credentials only; (b) the entity, resolved with those same
  // credentials. Both run before any authorization.
  async function resolveCaller(req: express.Request) {
    const credentials = await httpAuth.credentials(req, { allow: ['user'] });
    const resolved = await resolveEntity(
      catalog,
      credentials,
      req.params as any,
      deps.integrations,
    );
    return { credentials, resolved };
  }

  // (c) the named permission on this entity, then (d) ownership.
  async function checkPermissionAndOwner(
    credentials: BackstageCredentials,
    resolved: ResolvedEntity,
    permission: ResourcePermission,
  ): Promise<string> {
    if (!resolved.ownerRef)
      throw new InputError(`Entity ${resolved.entityRef} has no spec.owner`);
    const [decision] = await permissions.authorize(
      [{ permission, resourceRef: resolved.entityRef }],
      { credentials },
    );
    if (decision.result !== AuthorizeResult.ALLOW) {
      throw new NotAllowedError(
        `Not allowed: ${permission.name} on ${resolved.entityRef}`,
      );
    }
    const info = await userInfo.getUserInfo(credentials);
    if (!info.ownershipEntityRefs.includes(resolved.ownerRef)) {
      throw new NotAllowedError(
        `Not allowed: ${info.userEntityRef} is not an owner of ${resolved.entityRef}`,
      );
    }
    return info.userEntityRef;
  }

  // Every write route: its own permission AND ownership. The read-all grant is
  // never consulted here, so it cannot open a write.
  async function authorize(
    req: express.Request,
    permission: ResourcePermission,
  ): Promise<AuthorizedContext> {
    const { credentials, resolved } = await resolveCaller(req);
    const userEntityRef = await checkPermissionAndOwner(
      credentials,
      resolved,
      permission,
    );
    return { ...resolved, userEntityRef };
  }

  // Every read route: (gitlab.pipeline.read AND owner) OR gitlab.pipeline.read.all.
  // The read-all check is a basic permission, so it takes no entity; it is only
  // evaluated when the permission framework and gitlabPipelines.readAll are on.
  async function authorizeRead(
    req: express.Request,
  ): Promise<AuthorizedContext> {
    const { credentials, resolved } = await resolveCaller(req);
    if (permissionsEnabled && readAll) {
      const [decision] = await permissions.authorize(
        [{ permission: gitlabPipelineReadAllPermission }],
        { credentials },
      );
      if (decision.result === AuthorizeResult.ALLOW) {
        const info = await userInfo.getUserInfo(credentials);
        return { ...resolved, userEntityRef: info.userEntityRef };
      }
    }
    const userEntityRef = await checkPermissionAndOwner(
      credentials,
      resolved,
      gitlabPipelineReadPermission,
    );
    return { ...resolved, userEntityRef };
  }

  return { authorize, authorizeRead };
}
