import type { BackstageCredentials } from '@backstage/backend-plugin-api';
import type { Entity } from '@backstage/catalog-model';
import {
  ConflictError,
  InputError,
  NotAllowedError,
  NotFoundError,
} from '@backstage/errors';
import {
  API_BASE,
  CANARY,
  FakeGitlab,
  USER_PATH,
  USER_REF,
  json,
  status,
} from '../fixtures';
import { createProjectInitiatorMaintainerAction } from './projectInitiatorMaintainer';

const API_HOST = 'gitlab.example.com';
const GROUP = 'example-org';
const PROJECT_PATH = 'example-org/example-app';
const REPO_URL = `${API_HOST}?owner=${GROUP}&repo=example-app`;
const TOKEN = 'example-token';
const TOKEN_USER_ID = 42;
const PERSON_ID = 77;
const PERSON = 'example.user';
const MEMBER_PATH = `/members/all/${PERSON_ID}`;
const ADD_PATH = '/members';
const COMMITS_PATH = '/repository/commits?all=true&per_page=2';
const USER_CREDENTIALS = {
  principal: { type: 'user', userEntityRef: USER_REF },
} as unknown as BackstageCredentials;
const SERVICE_CREDENTIALS = {
  principal: { type: 'service', subject: 'plugin:scaffolder' },
} as unknown as BackstageCredentials;

const person = (annotations: Record<string, string> = {}): Entity => ({
  apiVersion: 'backstage.io/v1alpha1',
  kind: 'User',
  metadata: {
    name: PERSON,
    annotations: { [`${API_HOST}/user-id`]: String(PERSON_ID), ...annotations },
  },
  spec: {},
});

const project = (overrides: Record<string, unknown> = {}) => ({
  id: 1,
  path_with_namespace: PROJECT_PATH,
  creator_id: TOKEN_USER_ID,
  empty_repo: false,
  namespace: { full_path: GROUP },
  ...overrides,
});

const member = (accessLevel: number) => ({
  id: PERSON_ID,
  username: PERSON,
  access_level: accessLevel,
});

interface HarnessOptions {
  allowedGroups?: string[];
  entity?: Entity;
}

function harness(options: HarnessOptions = {}) {
  const gitlab = new FakeGitlab();
  const logger = {
    info: jest.fn(),
    warn: jest.fn(),
    error: jest.fn(),
    debug: jest.fn(),
  };
  const output = jest.fn();
  const getEntityByRef = jest.fn(async (ref: string) =>
    ref === USER_REF ? options.entity ?? person() : undefined,
  );
  // The usual path, so each test states only the reply it changes.
  gitlab.reply(USER_PATH, json({ id: TOKEN_USER_ID }));
  gitlab.reply('', json(project()));
  gitlab.reply(COMMITS_PATH, json([{ id: 'a'.repeat(40) }]));
  gitlab.reply(ADD_PATH, json(member(40), 201));
  const action = createProjectInitiatorMaintainerAction({
    gitlabIntegrations: {
      byHost: (host: string) =>
        host === API_HOST
          ? { config: { apiBaseUrl: API_BASE, token: TOKEN } }
          : undefined,
    },
    fetch: gitlab.fetch,
    auth: {
      isPrincipal: (credentials: BackstageCredentials, type: string) =>
        (credentials.principal as { type: string }).type === type,
      getOwnServiceCredentials: async () => SERVICE_CREDENTIALS,
    } as never,
    userInfo: {
      getUserInfo: async () => ({
        userEntityRef: USER_REF,
        ownershipEntityRefs: [USER_REF],
      }),
    },
    catalog: { getEntityByRef } as never,
    initiatorMaintainer: { allowedGroups: options.allowedGroups ?? [GROUP] },
  });
  const run = (
    input: Record<string, unknown> = {},
    credentials: BackstageCredentials = USER_CREDENTIALS,
  ) =>
    action.handler({
      input: { repoUrl: REPO_URL, ...input },
      logger,
      output,
      getInitiatorCredentials: async () => credentials,
    } as never);
  return { action, gitlab, logger, output, run, getEntityByRef };
}

const posts = (gitlab: FakeGitlab) =>
  gitlab.calls.filter(call => call.method === 'POST');

describe('gitlab:project:add-initiator-as-maintainer', () => {
  it('has the id the template calls it by, and takes only the repoUrl of the step that created the project', () => {
    const { action } = harness();

    expect(action.id).toBe('gitlab:project:add-initiator-as-maintainer');
    expect(action.schema?.input).toMatchObject({
      required: ['repoUrl'],
      additionalProperties: false,
    });
  });

  it('adds the person who ran the template as a Maintainer, and reports added', async () => {
    const w = harness();

    await w.run();

    expect(posts(w.gitlab)).toEqual([
      expect.objectContaining({
        path: ADD_PATH,
        body: JSON.stringify({ user_id: PERSON_ID, access_level: 40 }),
      }),
    ]);
    expect(w.output).toHaveBeenCalledWith('status', 'added');
    expect(w.output).toHaveBeenCalledWith('username', PERSON);
    expect(w.output).toHaveBeenCalledWith('projectPath', PROJECT_PATH);
  });

  it("finds the person's GitLab account with the portal's own credentials, from the initiator's User entity", async () => {
    const w = harness();

    await w.run();

    expect(w.getEntityByRef).toHaveBeenCalledWith(USER_REF, {
      credentials: SERVICE_CREDENTIALS,
    });
  });

  it('leaves a person who already has Owner through a group as they are, and reports already', async () => {
    const w = harness();
    w.gitlab.reply(MEMBER_PATH, json(member(50)));

    await w.run();

    expect(posts(w.gitlab)).toEqual([]);
    expect(w.gitlab.calls.map(call => call.path)).not.toContain(COMMITS_PATH);
    expect(w.output).toHaveBeenCalledWith('status', 'already');
  });

  it('leaves a person who is already a Maintainer as they are, so a retried step changes nothing', async () => {
    const w = harness();
    w.gitlab.reply(MEMBER_PATH, json(member(40)));

    await w.run();

    expect(posts(w.gitlab)).toEqual([]);
    expect(w.output).toHaveBeenCalledWith('status', 'already');
  });

  it('raises a person who has Developer through a group to Maintainer', async () => {
    const w = harness();
    w.gitlab.reply(MEMBER_PATH, json(member(30)));

    await w.run();

    expect(posts(w.gitlab)).toHaveLength(1);
    expect(w.output).toHaveBeenCalledWith('status', 'added');
  });

  it('adds the person to a project whose repository is still empty, without listing commits', async () => {
    const w = harness();
    w.gitlab.reply('', json(project({ empty_repo: true })));

    await w.run();

    expect(posts(w.gitlab)).toHaveLength(1);
    expect(w.gitlab.calls.map(call => call.path)).not.toContain(COMMITS_PATH);
  });

  it('counts the commits of every branch, not only the default one', async () => {
    const w = harness();

    await w.run();

    expect(w.gitlab.calls.map(call => call.path)).toContain(
      '/repository/commits?all=true&per_page=2',
    );
  });

  it('refuses a repository that is not empty when GitLab does not list its commits, and adds no one', async () => {
    const w = harness();
    w.gitlab.reply(COMMITS_PATH, status(404));

    await expect(w.run()).rejects.toThrow(
      /GitLab did not list the commits of the project/,
    );
    expect(posts(w.gitlab)).toEqual([]);
  });

  it('refuses a caller who is not a signed-in user before reading the catalog or GitLab', async () => {
    const w = harness();

    await expect(w.run({}, SERVICE_CREDENTIALS)).rejects.toThrow(
      NotAllowedError,
    );
    expect(w.gitlab.calls).toEqual([]);
    expect(w.getEntityByRef).not.toHaveBeenCalled();
  });

  it('refuses every project when no group is listed, and names the setting', async () => {
    const w = harness({ allowedGroups: [] });

    await expect(w.run()).rejects.toThrow(
      /appPublication\.initiatorMaintainer\.allowedGroups is missing or empty/,
    );
    expect(w.gitlab.calls).toEqual([]);
  });

  it.each([
    [
      'a subgroup of a listed group',
      `${API_HOST}?owner=${GROUP}/inner&repo=example-app`,
    ],
    [
      'a group that is not listed',
      `${API_HOST}?owner=other-org&repo=example-app`,
    ],
    [
      'a listed group written in other letter case',
      `${API_HOST}?owner=Example-Org&repo=example-app`,
    ],
  ])(
    'refuses a project in %s before any GitLab request',
    async (_, repoUrl) => {
      const w = harness();

      await expect(w.run({ repoUrl })).rejects.toThrow(
        /does not sit directly in a group on the portal's list/,
      );
      expect(w.gitlab.calls).toEqual([]);
    },
  );

  it.each([
    ['a web address', `https://${API_HOST}/${PROJECT_PATH}`],
    ['a path after the host', `${API_HOST}/x?owner=${GROUP}&repo=example-app`],
    ['an extra parameter', `${REPO_URL}&token=${CANARY}`],
    ['a user name', `${CANARY}@${API_HOST}?owner=${GROUP}&repo=example-app`],
    ['a fragment', `${REPO_URL}#${CANARY}`],
    ['no repo', `${API_HOST}?owner=${GROUP}`],
    [
      'a dot-dot group segment',
      `${API_HOST}?owner=${GROUP}/..&repo=example-app`,
    ],
    ['a dot-dot project name', `${API_HOST}?owner=${GROUP}&repo=..`],
    ['a project name with a slash', `${API_HOST}?owner=${GROUP}&repo=a/b`],
  ])('refuses a repoUrl with %s without repeating it', async (_, repoUrl) => {
    const w = harness();

    const failure = w.run({ repoUrl });

    await expect(failure).rejects.toThrow(InputError);
    await expect(failure).rejects.not.toThrow(new RegExp(CANARY));
    expect(w.gitlab.calls).toEqual([]);
    expect(JSON.stringify(w.logger.error.mock.calls)).not.toContain(CANARY);
  });

  it('refuses a host the portal has no GitLab integration for', async () => {
    const w = harness();

    await expect(
      w.run({
        repoUrl: `gitlab.other.example?owner=${GROUP}&repo=example-app`,
      }),
    ).rejects.toThrow(
      /no GitLab integration with a token for gitlab.other.example/,
    );
    expect(w.gitlab.calls).toEqual([]);
  });

  it('refuses a person whose User entity names no GitLab account on this host, before any GitLab request', async () => {
    const w = harness({
      entity: { ...person(), metadata: { name: PERSON, annotations: {} } },
    });

    await expect(w.run()).rejects.toThrow(
      /not linked to a gitlab.example.com account/,
    );
    expect(w.gitlab.calls).toEqual([]);
  });

  it('refuses a project the portal did not create, and adds no one', async () => {
    const w = harness();
    w.gitlab.reply('', json(project({ creator_id: 9 })));

    await expect(w.run()).rejects.toThrow(
      /was not created by the portal's GitLab user/,
    );
    expect(posts(w.gitlab)).toEqual([]);
  });

  it('refuses a project that already holds more than one commit, and adds no one', async () => {
    const w = harness();
    w.gitlab.reply(
      COMMITS_PATH,
      json([{ id: 'a'.repeat(40) }, { id: 'b'.repeat(40) }]),
    );

    await expect(w.run()).rejects.toThrow(/more than one commit/);
    expect(posts(w.gitlab)).toEqual([]);
  });

  it('refuses a project whose path GitLab writes differently', async () => {
    const w = harness();
    w.gitlab.reply(
      '',
      json(project({ path_with_namespace: 'example-org/Example-App' })),
    );

    await expect(w.run()).rejects.toThrow(
      /GitLab names the project differently/,
    );
    expect(posts(w.gitlab)).toEqual([]);
  });

  it('says GitLab has no such project when it answers 404', async () => {
    const w = harness();
    w.gitlab.reply('', status(404));

    await expect(w.run()).rejects.toThrow(NotFoundError);
    expect(posts(w.gitlab)).toEqual([]);
  });

  it("says GitLab refused the portal's token when it answers 401", async () => {
    const w = harness();
    w.gitlab.reply(USER_PATH, status(401));

    await expect(w.run()).rejects.toThrow(
      /GitLab refused the portal's token for example-org\/example-app/,
    );
  });

  it('reports already when another run added the person between the read and the write', async () => {
    const w = harness();
    w.gitlab.reply(MEMBER_PATH, status(404), json(member(40)));
    w.gitlab.reply(ADD_PATH, status(409));

    await w.run();

    expect(w.output).toHaveBeenCalledWith('status', 'already');
  });

  it('leaves a direct membership below Maintainer as it is, and says who can change it', async () => {
    const w = harness();
    w.gitlab.reply(MEMBER_PATH, status(404), json(member(30)));
    w.gitlab.reply(ADD_PATH, status(409));

    await expect(w.run()).rejects.toThrow(ConflictError);
  });

  it("says the portal's GitLab user cannot add members when GitLab answers 403 to the write", async () => {
    const w = harness();
    w.gitlab.reply(ADD_PATH, status(403));

    await expect(w.run()).rejects.toThrow(
      /The portal's GitLab user cannot add members to example-org\/example-app/,
    );
  });

  it('fails when GitLab adds the person with a role below Maintainer', async () => {
    const w = harness();
    w.gitlab.reply(ADD_PATH, json(member(30), 201));

    await expect(w.run()).rejects.toThrow(
      /did not confirm that you are a Maintainer/,
    );
  });

  it('names GitLab only by its status when it refuses the write for another reason', async () => {
    const w = harness();
    w.gitlab.reply(ADD_PATH, json({ message: CANARY }, 400));

    const failure = w.run();

    await expect(failure).rejects.toThrow(/HTTP 400/);
    await expect(failure).rejects.not.toThrow(new RegExp(CANARY));
  });

  it("never logs the portal's token, and logs the project path of a refused run", async () => {
    const w = harness();
    w.gitlab.reply('', json(project({ creator_id: 9 })));

    await expect(w.run()).rejects.toThrow();

    const logged = JSON.stringify([
      w.logger.info.mock.calls,
      w.logger.error.mock.calls,
    ]);
    expect(logged).not.toContain(TOKEN);
    expect(logged).toContain(`No one was made a Maintainer of ${PROJECT_PATH}`);
  });
});
