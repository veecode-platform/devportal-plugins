import type {
  AuthService,
  BackstageCredentials,
  UserInfoService,
} from '@backstage/backend-plugin-api';
import {
  ConflictError,
  InputError,
  NotAllowedError,
  NotFoundError,
} from '@backstage/errors';
import type { CatalogService } from '@backstage/plugin-catalog-node';
import { z } from 'zod/v3';
import { GROUP_PATH_PATTERN, type InitiatorMaintainerSettings } from './config';
import type { GitlabIntegrations } from './dependencies';
import type { FetchFunction } from './gitlab';
import { discard, readBody, readOk, sendToGitlab } from './gitlabRequest';

export const MAINTAINER_ACCESS_LEVEL = 40;

const PROJECT_NAME_PATTERN = /^[A-Za-z0-9._-]+$/;
const USER_ID_PATTERN = /^[1-9][0-9]*$/;
const SETTING = 'appPublication.initiatorMaintainer.allowedGroups';

/** A project as a template's repoUrl names it: the group it sits in directly, and its name there. */
export interface ProjectAddress {
  host: string;
  group: string;
  name: string;
}

export interface InitiatorMaintainerResult {
  status: 'added' | 'already';
  username: string;
  projectPath: string;
}

export interface InitiatorMaintainerDependencies {
  auth: AuthService;
  userInfo: UserInfoService;
  catalog: CatalogService;
  gitlabIntegrations: GitlabIntegrations;
  fetch: FetchFunction;
  initiatorMaintainer: InitiatorMaintainerSettings;
}

const userShape = z.object({ id: z.number().int() }).passthrough();

const projectShape = z
  .object({
    id: z.number().int(),
    path_with_namespace: z.string(),
    creator_id: z.number().int(),
    empty_repo: z.boolean(),
    namespace: z.object({ full_path: z.string() }).passthrough(),
  })
  .passthrough();

const memberShape = z
  .object({
    id: z.number().int(),
    username: z.string(),
    access_level: z.number().int(),
  })
  .passthrough();

const commitListShape = z.array(z.object({ id: z.string() }).passthrough());

/**
 * The parsed repoUrl of a scaffolder GitLab step, `<host>?owner=<group>&repo=<name>`,
 * or an input error that names no part of it.
 */
export function parseProjectAddress(repoUrl: string): ProjectAddress {
  const invalid = new InputError(
    'repoUrl must be the repoUrl of the step that created the project, of the form <host>?owner=<group>&repo=<project>, with nothing else',
  );
  let url: URL;
  try {
    url = new URL(`https://${repoUrl}`);
  } catch {
    throw invalid;
  }
  const keys = [...url.searchParams.keys()];
  const group = url.searchParams.get('owner') ?? '';
  const name = url.searchParams.get('repo') ?? '';
  if (
    url.username !== '' ||
    url.password !== '' ||
    url.pathname !== '/' ||
    repoUrl.includes('#') ||
    keys.length !== 2 ||
    !keys.includes('owner') ||
    !keys.includes('repo') ||
    !GROUP_PATH_PATTERN.test(group) ||
    group.split('/').some(segment => segment === '.' || segment === '..') ||
    !PROJECT_NAME_PATTERN.test(name) ||
    name === '.' ||
    name === '..'
  ) {
    throw invalid;
  }
  return { host: url.host, group, name };
}

export function projectPath(address: ProjectAddress): string {
  return `${address.group}/${address.name}`;
}

/**
 * Makes the person who ran the template a Maintainer of the project the run
 * created. Every check runs before the one write. The project must sit directly
 * in a listed group, have been created by the portal's GitLab user, and hold at
 * most one commit across all its branches, so a repository with history is not
 * opened to someone else. A person who is already a Maintainer or Owner, directly or through a
 * group, is left as they are, which also makes a retry safe.
 */
export async function addInitiatorAsMaintainer(
  deps: InitiatorMaintainerDependencies,
  options: { address: ProjectAddress; credentials: BackstageCredentials },
): Promise<InitiatorMaintainerResult> {
  const { address, credentials } = options;
  const path = projectPath(address);
  if (!deps.auth.isPrincipal(credentials, 'user')) {
    throw new NotAllowedError(
      'Only a signed-in user can be made a Maintainer of a project.',
    );
  }
  if (deps.initiatorMaintainer.allowedGroups.length === 0) {
    throw new NotAllowedError(
      `The portal has no group on its list, so it makes no one a Maintainer of any project: ${SETTING} is missing or empty. Tell the platform team.`,
    );
  }
  if (!deps.initiatorMaintainer.allowedGroups.includes(address.group)) {
    throw refusal(
      path,
      `The project does not sit directly in a group on the portal's list (${SETTING}).`,
    );
  }
  const integration = deps.gitlabIntegrations.byHost(address.host);
  const token = integration?.config.token;
  if (integration === undefined || !token) {
    throw new NotAllowedError(
      `The portal has no GitLab integration with a token for ${address.host}, so it cannot add you to ${path}. Tell the platform team.`,
    );
  }
  const userId = await initiatorGitlabUserId(deps, credentials, address.host);

  const apiBase = integration.config.apiBaseUrl;
  const projectUrl = `${apiBase}/projects/${encodeURIComponent(path)}`;
  const gitlab = (
    method: 'GET' | 'POST',
    url: string,
    body?: Record<string, number>,
  ) => sendToGitlab(deps.fetch, token, method, url, body);

  const tokenUser = await readOk(
    await refuseIfTokenRefused(await gitlab('GET', `${apiBase}/user`), path),
    userShape,
  );
  const projectResponse = await gitlab('GET', projectUrl);
  if (projectResponse.status === 404) {
    await discard(projectResponse);
    throw new NotFoundError(
      `GitLab has no project ${path}, or the portal cannot see it, so no one was added to it. Check the step that created it.`,
    );
  }
  const project = await readOk(
    await refuseIfTokenRefused(projectResponse, path),
    projectShape,
  );
  if (
    project.path_with_namespace !== path ||
    project.namespace.full_path !== address.group
  ) {
    throw refusal(path, 'GitLab names the project differently.');
  }
  if (project.creator_id !== tokenUser.id) {
    throw refusal(
      path,
      "The project was not created by the portal's GitLab user.",
    );
  }

  const current = await readMember(gitlab, projectUrl, userId, path);
  if (
    current !== undefined &&
    current.access_level >= MAINTAINER_ACCESS_LEVEL
  ) {
    return { status: 'already', username: current.username, projectPath: path };
  }

  // An empty repository has no commit to count. Any other repository must list
  // its commits, on every branch: a 404 here can mean a disabled repository.
  if (!project.empty_repo) {
    const commits = await gitlab(
      'GET',
      `${projectUrl}/repository/commits?all=true&per_page=2`,
    );
    if (commits.status === 404) {
      await discard(commits);
      throw refusal(path, 'GitLab did not list the commits of the project.');
    }
    const list = await readOk(
      await refuseIfTokenRefused(commits, path),
      commitListShape,
    );
    if (list.length > 1) {
      throw refusal(
        path,
        'The project already holds more than one commit, so it is not a repository this run has just created.',
      );
    }
  }

  const added = await gitlab('POST', `${projectUrl}/members`, {
    user_id: userId,
    access_level: MAINTAINER_ACCESS_LEVEL,
  });
  if (added.status === 201) {
    const member = await readBody(added, memberShape);
    if (member === undefined || member.access_level < MAINTAINER_ACCESS_LEVEL) {
      throw new ConflictError(
        `GitLab did not confirm that you are a Maintainer of ${path}. Open the project's members page, or tell the platform team.`,
      );
    }
    return { status: 'added', username: member.username, projectPath: path };
  }
  await discard(added);
  if (added.status === 409) {
    const now = await readMember(gitlab, projectUrl, userId, path);
    if (now !== undefined && now.access_level >= MAINTAINER_ACCESS_LEVEL) {
      return { status: 'already', username: now.username, projectPath: path };
    }
    throw new ConflictError(
      `You are already a member of ${path} with a role below Maintainer, so the portal left it as it is. Ask a Maintainer of the project to change your role.`,
    );
  }
  if (added.status === 401 || added.status === 403) {
    throw new NotAllowedError(
      `The portal's GitLab user cannot add members to ${path}, so you were not added. Tell the platform team.`,
    );
  }
  throw new ConflictError(
    `GitLab refused to add you to ${path} as a Maintainer (HTTP ${added.status}). Tell the platform team.`,
  );
}

/** The GitLab user id that the GitLab org provider wrote on the initiator's User entity. */
async function initiatorGitlabUserId(
  deps: InitiatorMaintainerDependencies,
  credentials: BackstageCredentials,
  host: string,
): Promise<number> {
  const { userEntityRef } = await deps.userInfo.getUserInfo(credentials);
  const entity = await deps.catalog.getEntityByRef(userEntityRef, {
    credentials: await deps.auth.getOwnServiceCredentials(),
  });
  const id = entity?.metadata.annotations?.[`${host}/user-id`];
  if (id === undefined || !USER_ID_PATTERN.test(id)) {
    throw new NotAllowedError(
      `Your portal user is not linked to a ${host} account, so the portal cannot make you a Maintainer. Tell the platform team.`,
    );
  }
  return Number(id);
}

/** The person's role in the project, inherited ones included, or undefined when they have none. */
async function readMember(
  gitlab: (method: 'GET', url: string) => Promise<Response>,
  projectUrl: string,
  userId: number,
  path: string,
): Promise<z.infer<typeof memberShape> | undefined> {
  const response = await gitlab('GET', `${projectUrl}/members/all/${userId}`);
  if (response.status === 404) {
    await discard(response);
    return undefined;
  }
  return readOk(await refuseIfTokenRefused(response, path), memberShape);
}

async function refuseIfTokenRefused(
  response: Response,
  path: string,
): Promise<Response> {
  if (response.status === 401 || response.status === 403) {
    await discard(response);
    throw new NotAllowedError(
      `GitLab refused the portal's token for ${path}, so no one was added to it. Tell the platform team.`,
    );
  }
  return response;
}

/** A refusal that says no one was added, and names no GitLab text. */
function refusal(path: string, detail: string): NotAllowedError {
  return new NotAllowedError(
    `${detail} The portal did not add anyone to ${path}. Tell the platform team.`,
  );
}
