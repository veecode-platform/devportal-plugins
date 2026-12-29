import {
  APP_REF,
  COMMIT,
  DEPLOY_JOB,
  NEWER,
  PROJECT_WEB_URL,
  SMOKE_FILE,
  json,
  paths,
  run,
  text,
  world,
  type World,
} from './fixtures';
import {
  GET_APP_STATUS,
  WAIT_FOR_APP_PUBLICATION,
} from './actions/appPublication';

const status = { app: APP_REF };
const wait = { app: APP_REF, commit: COMMIT };

const pipeline = (id: number, sha: string) => ({
  id,
  sha,
  ref: 'main',
  status: 'success',
  web_url: `${PROJECT_WEB_URL}/-/pipelines/${id}`,
});

const smokeFile = (commit: string, environment: string) =>
  JSON.stringify({
    schema: 2,
    job: DEPLOY_JOB,
    result: 'passed',
    code: 'ok',
    commit,
    environment,
    chart: null,
    pieces: [{ piece: 'back', result: 'passed', code: 'ok', checks: [] }],
  });

/**
 * Commits pushed straight to the default branch, newest first. Each one has its
 * own pipeline and a deploy job with the same number, which succeeded.
 */
function deployed(w: World, commits: readonly string[]): void {
  const pipelines = commits.map((sha, index) => pipeline(300 - index, sha));
  w.gitlab.reply(paths.newestMain, json(pipelines.slice(0, 1)));
  w.gitlab.reply(paths.mainPipelines, json(pipelines));
  w.gitlab.reply(paths.openRequests, json([]));
  for (const { id, sha } of pipelines) {
    w.gitlab.reply(paths.commitRequests(sha), json([]));
    w.gitlab.reply(paths.pipelineBySha(sha), json([pipeline(id, sha)]));
    w.gitlab.reply(
      paths.jobs(id),
      json([
        {
          id,
          name: DEPLOY_JOB,
          stage: 'deploy',
          status: 'success',
          web_url: `${PROJECT_WEB_URL}/-/jobs/${id}`,
        },
      ]),
    );
  }
}

describe('a result file for an environment that is not configured', () => {
  it('wait-for-app-publication logs the environment and the setting, and does not report the app as published', async () => {
    const w = world();
    deployed(w, [COMMIT]);
    w.gitlab.reply(
      paths.artifact(300, SMOKE_FILE),
      text(smokeFile(COMMIT, 'staging')),
    );

    const output = await run(w, WAIT_FOR_APP_PUBLICATION, wait);

    expect(output).toMatchObject({
      state: 'failed',
      deploy: { code: 'no_detail' },
    });
    expect(w.deps.logger.warn).toHaveBeenCalledTimes(1);
    const message = jest.mocked(w.deps.logger.warn).mock.calls[0][0];
    expect(message).toContain(APP_REF);
    expect(message).toContain('"staging"');
    expect(message).toContain('appPublication.environments');
  });

  it('get-app-status logs each environment once per call', async () => {
    const w = world();
    deployed(w, [NEWER, COMMIT]);
    w.gitlab.reply(
      paths.artifact(300, SMOKE_FILE),
      text(smokeFile(NEWER, 'staging')),
    );
    w.gitlab.reply(
      paths.artifact(299, SMOKE_FILE),
      text(smokeFile(COMMIT, 'staging')),
    );

    await run(w, GET_APP_STATUS, status);

    expect(w.deps.logger.warn).toHaveBeenCalledTimes(1);
  });

  it('logs nothing once the environment is configured', async () => {
    const w = world({ settings: { environments: ['staging'] } });
    deployed(w, [COMMIT]);
    w.gitlab.reply(
      paths.artifact(300, SMOKE_FILE),
      text(smokeFile(COMMIT, 'staging')),
    );

    const output = await run(w, WAIT_FOR_APP_PUBLICATION, wait);

    expect(output).toMatchObject({ state: 'published' });
    expect(w.deps.logger.warn).not.toHaveBeenCalled();
  });
});

describe('a deploy job that succeeded and left no result the portal can read', () => {
  it.each([
    ['no file', undefined],
    ['a file that is not a result', 'not a result file'],
    ['a file for another environment', smokeFile(COMMIT, 'staging')],
  ])(
    'says that the job succeeded and publication is not confirmed, with %s',
    async (_name, file) => {
      const w = world();
      deployed(w, [COMMIT]);
      if (file !== undefined) {
        w.gitlab.reply(paths.artifact(300, SMOKE_FILE), text(file));
      }

      for (const output of [
        await run(w, WAIT_FOR_APP_PUBLICATION, wait),
        await run(w, GET_APP_STATUS, status),
      ]) {
        expect(output.state).toBe('failed');
        expect(output.nextStep).toContain('The deploy job succeeded');
        expect(output.nextStep).toContain('cannot be confirmed');
        expect(output.nextStep).toContain(`${PROJECT_WEB_URL}/-/jobs/300`);
        expect(output.nextStep).not.toContain('The deploy failed');
        expect(output.nextStep).not.toContain('its log');
      }
    },
  );
});
