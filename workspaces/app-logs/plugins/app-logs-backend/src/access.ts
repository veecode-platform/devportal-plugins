import {
  type Entity,
  parseEntityRef,
  RELATION_OWNED_BY,
  RELATION_PART_OF,
  stringifyEntityRef,
} from '@backstage/catalog-model';
import type {
  AuthService,
  BackstageCredentials,
  PermissionsService,
  UserInfoService,
} from '@backstage/backend-plugin-api';
import { InputError, NotAllowedError } from '@backstage/errors';
import type { CatalogService } from '@backstage/plugin-catalog-node';
import { AuthorizeResult } from '@backstage/plugin-permission-common';
import { type AppLogsSettings, withAppName } from './config';
import { LABEL_VALUE } from './loki';
import { appLogsReadAllPermission } from './permissions';

const LOCATION_ANNOTATION = 'backstage.io/managed-by-location';
/** A Kubernetes name: the app's name becomes a namespace and a label value. */
const NAME_PATTERN = /^[a-z0-9](?:[-a-z0-9]{0,61}[a-z0-9])?$/;
/** Encoded dots, slashes and backslashes, which a server may decode after us. */
const HIDDEN_PATH_PATTERN = /%2e|%2f|%5c|\\/i;
const MAX_LISTED_APPS = 30;

export interface AccessDependencies {
  auth: AuthService;
  catalog: CatalogService;
  userInfo: UserInfoService;
  permissions: PermissionsService;
  /** False when the portal runs without its permission framework, which then allows everything. */
  permissionsEnabled: boolean;
  settings: Pick<AppLogsSettings, 'app' | 'supportContact' | 'readAll'>;
}

export interface AppPieceRef {
  name: string;
  componentRef: string;
}

export interface ReadableApp {
  name: string;
  appRef: string;
  reader: string;
  /** How the caller got in: their own app, or the permission to read every app. */
  access: 'owner' | 'read_all';
  pieces: AppPieceRef[];
  /** Components that say that they are part of the app and come from another address. */
  fromElsewhere: number;
}

/**
 * Finds the app and requires the caller to own it or to hold the permission to
 * read every app. It runs before any request to Loki or Kubernetes, so a
 * refused caller gets nothing that comes from the app.
 */
export async function requireReadableApp(
  deps: AccessDependencies,
  input: string,
  credentials: BackstageCredentials,
): Promise<ReadableApp> {
  const { auth, catalog, userInfo, settings } = deps;
  if (!auth.isPrincipal(credentials, 'user')) {
    throw new NotAllowedError("only a signed-in user can read an app's logs");
  }
  const info = await userInfo.getUserInfo(credentials);
  const owned = new Set(
    [info.userEntityRef, ...info.ownershipEntityRefs].map(ref =>
      normalizedRef(ref, 'default'),
    ),
  );
  const refuse = async (reason: string) =>
    new NotAllowedError(
      `${reason} ${await ownAppsSentence(deps, [...owned], credentials)}`,
    );

  const appRef = appRefOf(input, settings.app);
  const entity = appRef
    ? await catalog.getEntityByRef(appRef, { credentials })
    : undefined;
  if (!entity) {
    throw await refuse(`There is no app with the name "${safeName(input)}".`);
  }

  const owner = entity.spec?.owner;
  const isOwner =
    typeof owner === 'string' &&
    owned.has(normalizedRef(owner, entity.metadata.namespace ?? 'default'));
  if (!isOwner && !(await mayReadAll(deps, credentials))) {
    throw await refuse(
      `The person does not own "${entity.metadata.name}", so its logs are not theirs to read.`,
    );
  }

  const name = entity.metadata.name;
  if (!NAME_PATTERN.test(name)) {
    throw new NotAllowedError(
      `The portal finds logs by the app's name, and it can do that only for a name of up to 63 lowercase letters, digits and hyphens. "${safeName(
        name,
      )}" is not one, so the portal cannot read its logs. Tell ${
        settings.supportContact
      }; do not change the code.`,
    );
  }
  if (!comesFrom(entity, name, settings)) {
    throw new NotAllowedError(
      `The catalog does not say that "${safeName(
        name,
      )}" comes from its own repository, so the portal cannot tell which logs are its own. Tell ${
        settings.supportContact
      }; do not change the code.`,
    );
  }

  const ref = stringifyEntityRef(entity);
  const filter = { kind: 'component', [`relations.${RELATION_PART_OF}`]: ref };
  const { items } =
    settings.app.entityKind === 'System'
      ? await catalog.getEntities({ filter }, { credentials })
      : { items: [entity] };
  // Any repository may declare a Component as part of a System, so only the
  // ones of the app's own repository count.
  const own = items.filter(component => comesFrom(component, name, settings));
  return {
    name,
    appRef: ref,
    reader: info.userEntityRef,
    access: isOwner ? 'owner' : 'read_all',
    fromElsewhere: items.length - own.length,
    pieces: own
      .filter(component => LABEL_VALUE.test(component.metadata.name))
      .map(component => ({
        name: pieceName(component.metadata.name, name),
        componentRef: stringifyEntityRef(component),
      })),
  };
}

export function pieceName(resource: string, app: string): string {
  const prefix = `${app}-`;
  return resource.startsWith(prefix) && resource.length > prefix.length
    ? resource.slice(prefix.length)
    : resource;
}

function appRefOf(
  input: string,
  { entityKind: kind, entityNamespace: namespace }: AppLogsSettings['app'],
): string | undefined {
  const refOf = (name: string) => stringifyEntityRef({ kind, namespace, name });
  let ref;
  try {
    ref = parseEntityRef(input.trim(), {
      defaultKind: kind,
      defaultNamespace: namespace,
    });
  } catch {
    throw new InputError(
      `app must be the app's name, for example ${refOf('example-app')}`,
    );
  }
  const expected = refOf(ref.name);
  return stringifyEntityRef(ref) === expected ? expected : undefined;
}

async function mayReadAll(
  deps: AccessDependencies,
  credentials: BackstageCredentials,
): Promise<boolean> {
  if (!deps.permissionsEnabled || !deps.settings.readAll) {
    return false;
  }
  const [decision] = await deps.permissions.authorize(
    [{ permission: appLogsReadAllPermission }],
    { credentials },
  );
  return decision.result === AuthorizeResult.ALLOW;
}

/**
 * Compares where the catalog read the entity with the place the app's name
 * says. Both sides are parsed, because a raw prefix would accept a path that
 * walks out of the repository with `..`.
 */
function comesFrom(
  entity: Entity,
  app: string,
  settings: Pick<AppLogsSettings, 'app'>,
): boolean {
  const recorded = entity.metadata.annotations?.[LOCATION_ANNOTATION];
  if (!recorded?.startsWith('url:')) {
    return false;
  }
  const raw = recorded.slice('url:'.length);
  // An address drops its tabs and line breaks when it is parsed, so one of them
  // could hide an encoded dot from the test.
  if (HIDDEN_PATH_PATTERN.test(raw.split('?', 1)[0]) || /[#\t\r\n]/.test(raw)) {
    return false;
  }
  let actual: URL;
  let expected: URL;
  try {
    actual = new URL(raw);
    expected = new URL(withAppName(settings.app.location, app));
  } catch {
    return false;
  }
  const folder = expected.pathname.endsWith('/')
    ? expected.pathname
    : `${expected.pathname}/`;
  return (
    actual.origin === expected.origin &&
    !actual.username &&
    !actual.password &&
    (actual.pathname === expected.pathname ||
      actual.pathname.startsWith(folder)) &&
    // Some servers keep the branch, or the whole path, in the query.
    queryOf(actual) === queryOf(expected)
  );
}

function queryOf({ searchParams }: URL): string {
  const pairs = new URLSearchParams(searchParams);
  // It keeps the order of the values of one key.
  pairs.sort();
  return pairs.toString();
}

async function ownAppsSentence(
  deps: AccessDependencies,
  owned: string[],
  credentials: BackstageCredentials,
): Promise<string> {
  const { entityKind, entityNamespace } = deps.settings.app;
  const { items } = await deps.catalog.getEntities(
    {
      filter: {
        kind: entityKind,
        'metadata.namespace': entityNamespace,
        [`relations.${RELATION_OWNED_BY}`]: owned,
      },
      fields: ['metadata.name', 'metadata.annotations'],
    },
    { credentials },
  );
  if (items.length === 0) {
    return `This person owns no ${entityKind} in the catalog namespace ${entityNamespace}, and in this portal an app is one. Ask who owns the app they mean.`;
  }
  // Anyone may declare an app and name this person as its owner, so the name
  // of one that does not come from its own repository is not repeated.
  const own = items
    .filter(item => comesFrom(item, item.metadata.name, deps.settings))
    .map(item => item.metadata.name)
    .sort();
  const readable = own.filter(name => NAME_PATTERN.test(name));
  const others = own.filter(name => !NAME_PATTERN.test(name));
  const strange = items.length - own.length;
  const { supportContact } = deps.settings;
  return [
    readable.length > 0
      ? `The apps of this person are: ${listOf(
          readable,
        )}. If one of them looks like the app they mean, confirm it with them and call again with that name.`
      : 'The portal can read the logs of no app of this person.',
    ...(others.length > 0
      ? [
          `This person ${readable.length > 0 ? 'also ' : ''}owns ${listOf(
            others,
          )}, whose logs the portal cannot read because of the name. If they mean one of these, tell ${supportContact}.`,
        ]
      : []),
    ...(strange > 0
      ? [
          `The catalog names this person as the owner of ${strange} more, not listed here because the catalog does not say that they come from their own repository. If they mean one of these, tell ${supportContact}.`,
        ]
      : []),
    'If the app they mean is none of these, it belongs to someone else: they ask its owner.',
  ].join(' ');
}

function listOf(names: string[]): string {
  const more = names.length - MAX_LISTED_APPS;
  return `${names.slice(0, MAX_LISTED_APPS).join(', ')}${
    more > 0 ? `, and ${more} more` : ''
  }`;
}

/** What a person typed, without what could look like something else in a sentence or a log. */
export function safeName(text: string): string {
  return text.replace(/[^A-Za-z0-9:/._ -]/g, '').slice(0, 100);
}

/** `example-team` in an entity names the group of the entity's own namespace, as in the catalog. */
function normalizedRef(ref: string, defaultNamespace: string): string {
  try {
    return stringifyEntityRef(
      parseEntityRef(ref, { defaultKind: 'group', defaultNamespace }),
    );
  } catch {
    return ref;
  }
}
