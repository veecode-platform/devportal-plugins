import type {
  AuthService,
  BackstageCredentials,
  UserInfoService,
} from '@backstage/backend-plugin-api';
import type { CatalogService } from '@backstage/plugin-catalog-node';

const USER_ID_PATTERN = /^[1-9][0-9]*$/;

/**
 * The caller's GitLab user id on `host`, from the `<host>/user-id` annotation the
 * GitLab org provider writes on User entities, or undefined when the User entity
 * has none. The entity is read with the module's own credentials, because a role
 * whose catalog read is conditional may not read its own User entity.
 */
export async function gitlabUserIdOf(
  deps: {
    auth: AuthService;
    userInfo: UserInfoService;
    catalog: CatalogService;
  },
  credentials: BackstageCredentials,
  host: string,
): Promise<number | undefined> {
  const { userEntityRef } = await deps.userInfo.getUserInfo(credentials);
  const entity = await deps.catalog.getEntityByRef(userEntityRef, {
    credentials: await deps.auth.getOwnServiceCredentials(),
  });
  const id = entity?.metadata.annotations?.[`${host}/user-id`];
  return id !== undefined && USER_ID_PATTERN.test(id) ? Number(id) : undefined;
}
