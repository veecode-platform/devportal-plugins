import {
  APP_REF,
  COMMIT,
  MERGE_COMMIT,
  PROJECT_WEB_URL,
  exampleComponent,
  json,
  paths,
  run,
  world,
  type World,
} from './fixtures';
import {
  GET_APP_STATUS,
  WAIT_FOR_APP_PUBLICATION,
} from './actions/appPublication';

const pipeline = (id: number, sha: string) => ({
  id,
  sha,
  ref: 'main',
  status: 'success',
  web_url: `${PROJECT_WEB_URL}/-/pipelines/${id}`,
});

function emptySheet(w: World): void {
  w.gitlab.reply(paths.newestMain, json([]));
  w.gitlab.reply(paths.mainPipelines, json([]));
  w.gitlab.reply(paths.openRequests, json([]));
}

/** The commit was pushed straight to the default branch, and its pipeline has no deploy job. */
function landedWithoutDeploy(w: World): void {
  w.gitlab.reply(paths.commitRequests(COMMIT), json([]));
  w.gitlab.reply(paths.pipelineBySha(COMMIT), json([pipeline(201, COMMIT)]));
  w.gitlab.reply(paths.jobs(201), json([]));
}

/** The commit was merged, and the pipeline of the merge has no deploy job. */
function mergedWithoutDeploy(w: World): void {
  w.gitlab.reply(
    paths.commitRequests(COMMIT),
    json([{ iid: 7, state: 'merged', target_branch: 'main', sha: COMMIT }]),
  );
  w.gitlab.reply(
    paths.request(7),
    json({
      iid: 7,
      state: 'merged',
      sha: COMMIT,
      target_branch: 'main',
      web_url: `${PROJECT_WEB_URL}/-/merge_requests/7`,
      merge_commit_sha: MERGE_COMMIT,
    }),
  );
  w.gitlab.reply(
    paths.pipelineBySha(MERGE_COMMIT),
    json([pipeline(201, MERGE_COMMIT)]),
  );
  w.gitlab.reply(paths.jobs(201), json([]));
}

const LONG_NAME = `example-app-${'a'.repeat(32)}`;

describe('Components whose names are not piece names', () => {
  it('logs the Components left out, and keeps the others in the sheet', async () => {
    const w = world({
      components: [
        exampleComponent('example-app-back'),
        exampleComponent('example-app-my.api'),
        exampleComponent(LONG_NAME),
      ],
    });
    emptySheet(w);

    const output = await run(w, GET_APP_STATUS, { app: APP_REF });

    expect(output.pieces).toEqual([
      { entityRef: 'component:default/example-app-back' },
    ]);
    expect(output.state).toBe('not_published');
    expect(w.deps.logger.warn).toHaveBeenCalledTimes(1);
    const message = jest.mocked(w.deps.logger.warn).mock.calls[0][0];
    expect(message).toContain('system:default/example-app');
    expect(message).toContain('component:default/example-app-my.api');
    expect(message).toContain(`component:default/${LONG_NAME}`);
    expect(message).not.toContain('component:default/example-app-back');
    expect(message).toContain('^[a-z][a-z0-9-]{0,30}$');
  });

  it('logs nothing when every name is a piece name', async () => {
    const w = world();
    emptySheet(w);

    await run(w, GET_APP_STATUS, { app: APP_REF });

    expect(w.deps.logger.warn).not.toHaveBeenCalled();
  });

  it('get-app-status names the rule, not a missing piece, when no name is a piece name', async () => {
    const w = world({ components: [exampleComponent('example-app-my.api')] });
    emptySheet(w);

    const output = await run(w, GET_APP_STATUS, { app: APP_REF });

    expect(output).toMatchObject({ state: 'no_pieces', pieces: [] });
    expect(output.nextStep).toContain('none of their names is a piece name');
    expect(output.nextStep).toContain('at most 31 characters');
    expect(output.nextStep).not.toContain('has no piece yet');
    expect(output.nextStep).not.toContain('my.api');
  });

  it.each([
    [
      'a direct push',
      landedWithoutDeploy,
      'The change is on the default branch',
    ],
    ['a merge', mergedWithoutDeploy, 'The change is merged'],
  ])(
    'wait-for-app-publication names the rule after %s when no name is a piece name',
    async (_name, landed, start) => {
      const w = world({ components: [exampleComponent('example-app-my.api')] });
      landed(w);

      const output = await run(w, WAIT_FOR_APP_PUBLICATION, {
        app: APP_REF,
        commit: COMMIT,
      });

      expect(output).toMatchObject({ done: true, state: 'merged' });
      expect(output.nextStep).toContain(start);
      expect(output.nextStep).toContain('none of their names is a piece name');
      expect(output.nextStep).not.toContain('has no piece yet');
    },
  );

  it('wait-for-app-publication does not name the rule when one name is a piece name', async () => {
    const w = world({
      components: [
        exampleComponent('example-app-back'),
        exampleComponent('example-app-my.api'),
      ],
    });
    landedWithoutDeploy(w);

    const output = await run(w, WAIT_FOR_APP_PUBLICATION, {
      app: APP_REF,
      commit: COMMIT,
    });

    expect(output).toMatchObject({ done: true, state: 'merged' });
    expect(output.nextStep).not.toContain(
      'none of their names is a piece name',
    );
  });
});
