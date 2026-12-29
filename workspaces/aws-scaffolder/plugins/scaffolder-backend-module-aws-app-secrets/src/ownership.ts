import {
  type CompoundEntityRef,
  type Entity,
  parseEntityRef,
  stringifyEntityRef,
} from '@backstage/catalog-model';
import type {
  AuthService,
  BackstageCredentials,
  PermissionsService,
  UserInfoService,
} from '@backstage/backend-plugin-api';
import type { CatalogService } from '@backstage/plugin-catalog-node';
import { AuthorizeResult } from '@backstage/plugin-permission-common';
import { appSecretsListAllPermission } from './permissions';
import { DEFAULT_NAMESPACE } from './names';

export interface OwnershipServices {
  auth: AuthService;
  catalog: CatalogService;
  userInfo: UserInfoService;
}

export interface ListPermissionServices {
  permissions: PermissionsService;
  /** The root config's permission.enabled. With it off, aws-app-secrets.list.all is not asked. */
  permissionsEnabled: boolean;
}

export interface OwnedSystem {
  system: Entity;
  user: { entityRef: string; name: string };
}

export function parseSystemRef(app: string): CompoundEntityRef {
  const refusal = new Error(
    `app must be a System entity reference, for example system:${DEFAULT_NAMESPACE}/example-app`,
  );
  let ref: CompoundEntityRef;
  try {
    ref = parseEntityRef(app);
  } catch {
    throw refusal;
  }
  if (ref.kind !== 'system') {
    throw refusal;
  }
  return ref;
}

type OwnershipOptions = OwnershipServices & {
  app: CompoundEntityRef;
  credentials: BackstageCredentials;
};

/**
 * Requires the caller to be a user who owns the System. The owner and the
 * user's own refs are compared in their full form, so `group:example-team` and
 * `group:default/example-team` are the same owner.
 */
export async function requireOwnedSystem(
  options: OwnershipOptions,
): Promise<OwnedSystem> {
  const { system, user } = await lookupOwned(
    options,
    async () => options.credentials,
  );
  if (!system) {
    throw new Error(
      `System "${stringifyEntityRef(
        options.app,
      )}" was not found, or the user cannot read it`,
    );
  }
  return { system, user };
}

export async function findOwnedSystem(
  options: OwnershipOptions,
): Promise<{ system: Entity | undefined; user: OwnedSystem['user'] }> {
  return lookupOwned(options, () => options.auth.getOwnServiceCredentials());
}

/**
 * The read of list-app-secrets. A signed-in user who holds
 * aws-app-secrets.list.all reads a System they do not own, with the caller's
 * own credentials; everyone else gets requireOwnedSystem. Only the list action
 * calls this function. The register and login-client actions keep
 * requireOwnedSystem and findOwnedSystem, which have no exception.
 */
export async function requireListableSystem(
  options: OwnershipOptions & ListPermissionServices,
): Promise<OwnedSystem> {
  const {
    auth,
    catalog,
    userInfo,
    permissions,
    permissionsEnabled,
    app,
    credentials,
  } = options;
  if (!auth.isPrincipal(credentials, 'user')) {
    throw new Error('only a signed-in user can work with app secrets');
  }
  if (!permissionsEnabled || !(await holdsListAll(permissions, credentials))) {
    return requireOwnedSystem(options);
  }

  const info = await userInfo.getUserInfo(credentials);
  const ref = stringifyEntityRef(app);
  const system = await catalog.getEntityByRef(ref, { credentials });
  if (!system) {
    throw new Error(
      `System "${ref}" was not found, or the user cannot read it`,
    );
  }
  return {
    system,
    user: {
      entityRef: info.userEntityRef,
      name: parseEntityRef(info.userEntityRef).name,
    },
  };
}

async function holdsListAll(
  permissions: PermissionsService,
  credentials: BackstageCredentials,
): Promise<boolean> {
  const [decision] = await permissions.authorize(
    [{ permission: appSecretsListAllPermission }],
    { credentials },
  );
  return decision.result === AuthorizeResult.ALLOW;
}

async function lookupOwned(
  options: OwnershipOptions,
  readerCredentials: () => Promise<BackstageCredentials>,
): Promise<{ system: Entity | undefined; user: OwnedSystem['user'] }> {
  const { auth, catalog, userInfo, app, credentials } = options;
  if (!auth.isPrincipal(credentials, 'user')) {
    throw new Error('only a signed-in user can work with app secrets');
  }

  const info = await userInfo.getUserInfo(credentials);
  const ref = stringifyEntityRef(app);
  const user = {
    entityRef: info.userEntityRef,
    name: parseEntityRef(info.userEntityRef).name,
  };
  const system = await catalog.getEntityByRef(ref, {
    credentials: await readerCredentials(),
  });
  if (!system) {
    return { system: undefined, user };
  }

  const owner = system.spec?.owner;
  if (typeof owner !== 'string') {
    throw new Error(`System "${ref}" has no owner`);
  }
  const ownerRef = normalizedRef(owner);
  const ownedRefs = new Set(
    [info.userEntityRef, ...info.ownershipEntityRefs].map(normalizedRef),
  );
  if (!ownedRefs.has(ownerRef)) {
    throw new Error(`the user does not own System "${ref}"`);
  }

  return { system, user };
}

function normalizedRef(ref: string): string {
  try {
    return stringifyEntityRef(
      parseEntityRef(ref, {
        defaultKind: 'group',
        defaultNamespace: DEFAULT_NAMESPACE,
      }),
    );
  } catch {
    return ref;
  }
}
