import { AuthService } from '@backstage/backend-plugin-api';
import { stringifyEntityRef } from '@backstage/catalog-model';
import { CatalogService } from '@backstage/plugin-catalog-node';
import { raceRequest } from './request';

const USER_FIELDS = ['kind', 'metadata.namespace', 'metadata.name'];

/** The users whose work never counts, as lowercase entity refs. */
export interface ExcludedUsersResolver {
  /** Reads the current members of the excluded groups. Throws once `signal` aborts. */
  resolve(signal: AbortSignal): Promise<ReadonlySet<string>>;
}

export interface CatalogExcludedUsersOptions {
  auth: AuthService;
  catalog: CatalogService;
  /** Entity refs of users. */
  excludedUsers: string[];
  /** Entity refs of groups; their direct members are excluded. */
  excludedGroups: string[];
}

export class CatalogExcludedUsers implements ExcludedUsersResolver {
  readonly #options: CatalogExcludedUsersOptions;

  constructor(options: CatalogExcludedUsersOptions) {
    this.#options = options;
  }

  async resolve(signal: AbortSignal): Promise<ReadonlySet<string>> {
    const { auth, catalog, excludedUsers, excludedGroups } = this.#options;
    const credentials = await auth.getOwnServiceCredentials();
    const members = await Promise.all(
      excludedGroups.map(async groupRef => {
        const { items } = await raceRequest(
          catalog.getEntities(
            {
              filter: { kind: 'User', 'relations.memberof': groupRef },
              fields: USER_FIELDS,
            },
            { credentials },
          ),
          signal,
        );
        // A renamed or emptied group would otherwise stop excluding anyone
        // without a sign.
        if (items.length === 0) {
          throw new Error(
            `the excluded group ${groupRef} has no members in the catalog`,
          );
        }
        return items.map(user => stringifyEntityRef(user));
      }),
    );
    signal.throwIfAborted();
    return new Set(
      [...excludedUsers, ...members.flat()].map(ref => ref.toLowerCase()),
    );
  }
}
