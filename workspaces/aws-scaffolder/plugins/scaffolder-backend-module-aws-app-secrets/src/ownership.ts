import {
  type CompoundEntityRef,
  type Entity,
  parseEntityRef,
  stringifyEntityRef,
} from '@backstage/catalog-model';
import type {
  AuthService,
  BackstageCredentials,
  LoggerService,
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
  /**
   * True only when appSecrets.listAll and permission.enabled are both true.
   * Only then the permission is asked, and only for a caller who is not the owner.
   */
  readAllEnabled: boolean;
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
 * The read of list-app-secrets. The owner is accepted by the owner rule of
 * lookupOwned, which this function repeats and leaves as it is. Only a caller
 * who is not the owner is asked for aws-app-secrets.list.all (PDR-012), and only
 * when appSecrets.listAll and permission.enabled are both on. A failed check
 * refuses the caller as a non-owner. Only the list action calls this function:
 * register-app-secret and ensure-app-login-client keep requireOwnedSystem and
 * findOwnedSystem, which have no exception.
 */
export async function requireListableSystem(
  options: OwnershipOptions &
    ListPermissionServices & { logger: LoggerService },
): Promise<OwnedSystem> {
  const {
    auth,
    catalog,
    userInfo,
    permissions,
    readAllEnabled,
    logger,
    app,
    credentials,
  } = options;
  if (!readAllEnabled) {
    return requireOwnedSystem(options);
  }
  if (!auth.isPrincipal(credentials, 'user')) {
    throw new Error('only a signed-in user can work with app secrets');
  }

  const info = await userInfo.getUserInfo(credentials);
  const ref = stringifyEntityRef(app);
  const system = await catalog.getEntityByRef(ref, { credentials });
  if (!system) {
    throw new Error(
      `System "${ref}" was not found, or the user cannot read it`,
    );
  }
  const user = {
    entityRef: info.userEntityRef,
    name: parseEntityRef(info.userEntityRef).name,
  };

  const owner = system.spec?.owner;
  const ownedRefs = new Set(
    [info.userEntityRef, ...info.ownershipEntityRefs].map(normalizedRef),
  );
  if (typeof owner === 'string' && ownedRefs.has(normalizedRef(owner))) {
    return { system, user };
  }
  if (await holdsListAll(permissions, credentials, logger)) {
    return { system, user };
  }
  throw new Error(`the user does not own System "${ref}"`);
}

/**
 * Asks the permission for a caller who is not the owner. When the check itself
 * fails, the caller is refused as a non-owner. The log names the error and no
 * one: neither the caller nor the app.
 */
async function holdsListAll(
  permissions: PermissionsService,
  credentials: BackstageCredentials,
  logger: LoggerService,
): Promise<boolean> {
  try {
    const [decision] = await permissions.authorize(
      [{ permission: appSecretsListAllPermission }],
      { credentials },
    );
    return decision.result === AuthorizeResult.ALLOW;
  } catch (error) {
    logger.warn(
      `The aws-app-secrets.list.all check failed, so a caller who does not own the app was refused. Error: ${
        error instanceof Error ? error.name : 'not an Error'
      }.`,
    );
    return false;
  }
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
