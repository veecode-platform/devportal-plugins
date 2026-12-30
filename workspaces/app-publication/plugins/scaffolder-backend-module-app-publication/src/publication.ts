import { z } from 'zod/v3';
import { type Clock } from './dependencies';
import {
  changedPaths,
  describeFailedJobs,
  type DeployStep,
  type FailureContext,
  jobEntry,
  readDeployStep,
  type RequestFailure,
} from './failures';
import {
  commitMergeRequestShape,
  diffShape,
  jobShape,
  type JobShape,
  mergeRequestShape,
  type MergeRequestShape,
  pipelineShape,
  type PipelineShape,
} from './gitlabShapes';
import { linkText, shownLink } from './links';
import * as S from './sentences';
import type {
  FailedJob,
  MergeRequestOut,
  PipelineOut,
  WaitOutput,
} from './types';

/** Pipeline states that have not finished yet. */
export const RUNNING_STATES = [
  'created',
  'waiting_for_resource',
  'preparing',
  'pending',
  'running',
  'scheduled',
];
const DEPLOY_RUNNING_STATES = [...RUNNING_STATES, 'manual'];
/** Deploy job states for a job that did not run. */
const DEPLOY_NOT_RUN_STATES = ['skipped', 'canceled'];
const MAX_FOLLOWED_COMMITS = 3;
const SAFE_WORD = /^[a-z_]{1,40}$/;

export interface Observation {
  done: boolean;
  state: WaitOutput['state'];
  step?: WaitOutput['step'];
  followedCommit?: string;
  mergeRequest?: MergeRequestOut;
  pipeline?: PipelineOut;
  failedJobs?: FailedJob[];
  deploy?: WaitOutput['deploy'];
  nextStep: string;
}

export function encodeRef(ref: string): string {
  return encodeURIComponent(ref);
}

export function pipelineOut(
  projectWebUrl: string,
  pipeline: PipelineShape,
  defaultBranch: string,
): PipelineOut {
  const webUrl = shownLink(projectWebUrl, pipeline.web_url);
  return {
    id: pipeline.id,
    commit: pipeline.sha,
    ref: pipeline.ref ?? defaultBranch,
    status: pipeline.status,
    ...(webUrl !== undefined ? { webUrl } : {}),
  };
}

export function mergeRequestOut(
  projectWebUrl: string,
  mr: MergeRequestShape,
): MergeRequestOut {
  const status = mr.detailed_merge_status ?? 'unknown';
  const webUrl = shownLink(projectWebUrl, mr.web_url);
  return {
    iid: mr.iid,
    state: mr.state,
    autoMerge: mr.merge_when_pipeline_succeeds ?? false,
    mergeStatus: SAFE_WORD.test(status) ? status : 'unknown',
    ...(webUrl !== undefined ? { webUrl } : {}),
  };
}

export async function pipelineJobs(
  ctx: FailureContext,
  pipelineId: number,
): Promise<JobShape[]> {
  return (
    (await ctx.gitlab.json(
      `/pipelines/${pipelineId}/jobs?per_page=100`,
      z.array(jobShape),
    )) ?? []
  );
}

/** The request's changed paths, read from GitLab's own diff and only when a contract failure needs them. */
export function requestFailure(
  ctx: FailureContext,
  iid: number,
): RequestFailure {
  let loaded: Promise<ReadonlySet<string>> | undefined;
  return {
    iid,
    diffPaths() {
      loaded ??= ctx.gitlab
        .json(`/merge_requests/${iid}/diffs?per_page=100`, z.array(diffShape))
        .then(diffs => changedPaths(diffs ?? []));
      return loaded;
    },
  };
}

function waitingForPush(commit: string): Observation {
  return {
    done: false,
    state: 'waiting_for_push',
    nextStep: S.WAITING_FOR_PUSH(commit),
  };
}

/** The route of a commit pushed straight to the default branch. */
export function directRoute(ctx: FailureContext): S.Route {
  return { kind: 'direct_push', defaultBranch: ctx.defaultBranch };
}

/** The requests that GitLab lists for a commit and that target the default branch. */
async function defaultBranchRequests(
  ctx: FailureContext,
  commit: string,
): Promise<z.infer<typeof commitMergeRequestShape>[]> {
  const listed = await ctx.gitlab.json(
    `/repository/commits/${commit}/merge_requests`,
    z.array(commitMergeRequestShape),
  );
  return (listed ?? []).filter(
    request => request.target_branch === ctx.defaultBranch,
  );
}

/**
 * The route a default-branch commit took: a request that targets the default
 * branch and lists the commit landed it; otherwise it was pushed straight to it.
 */
export async function routeOf(
  ctx: FailureContext,
  commit: string,
): Promise<S.Route> {
  const targets = await defaultBranchRequests(ctx, commit);
  return targets.length > 0 ? S.VIA_MERGE_REQUEST : directRoute(ctx);
}

/** Which of the target branch's requests holds the commit: the one named, else the open one, else the newest. */
function chooseRequest<T extends { iid: number; state: string }>(
  targets: readonly T[],
  named: number | undefined,
): T | undefined {
  if (named !== undefined) {
    return targets.find(target => target.iid === named);
  }
  const ordered = [...targets].sort((a, b) => b.iid - a.iid);
  return ordered.find(target => target.state === 'opened') ?? ordered[0];
}

/** One read of GitLab, with no waiting: where the commit's change stands right now. */
export async function observeCommit(
  ctx: FailureContext,
  input: { commit: string; mergeRequest?: number },
): Promise<Observation> {
  const targets = await defaultBranchRequests(ctx, input.commit);
  const chosen = chooseRequest(targets, input.mergeRequest);
  if (chosen === undefined) {
    return observeDirectCommit(ctx, input.commit);
  }
  const mr = await ctx.gitlab.json(
    `/merge_requests/${chosen.iid}`,
    mergeRequestShape,
  );
  if (mr === undefined) {
    return waitingForPush(input.commit);
  }
  const followedCommit = mr.sha !== input.commit ? mr.sha : undefined;
  const request = mergeRequestOut(ctx.projectWebUrl, mr);

  if (mr.state === 'closed') {
    return {
      done: true,
      state: 'closed',
      mergeRequest: request,
      followedCommit,
      nextStep: S.SENTENCE.closed,
    };
  }
  if (mr.state === 'merged') {
    const landed = mr.merge_commit_sha ?? mr.squash_commit_sha ?? mr.sha;
    const after = await observeDefaultBranch(ctx, landed, S.VIA_MERGE_REQUEST);
    return {
      ...after,
      mergeRequest: request,
      followedCommit: after.followedCommit ?? followedCommit,
    };
  }
  return observeOpenRequest(ctx, mr, request, followedCommit);
}

/**
 * A commit pushed straight to the default branch has no merge request. Its
 * default-branch pipeline is followed the way the landed commit of a merge is.
 * Until GitLab shows that pipeline, the commit is still waiting for the push.
 */
async function observeDirectCommit(
  ctx: FailureContext,
  commit: string,
): Promise<Observation> {
  const pipelines = await defaultBranchPipelines(ctx, commit);
  if (pipelines.length === 0) {
    return waitingForPush(commit);
  }
  return observeDefaultBranch(ctx, commit, directRoute(ctx));
}

async function observeOpenRequest(
  ctx: FailureContext,
  mr: MergeRequestShape,
  request: MergeRequestOut,
  followedCommit: string | undefined,
): Promise<Observation> {
  const head = mr.head_pipeline;
  const checking: Observation = {
    done: false,
    state: 'checking',
    mergeRequest: request,
    followedCommit,
    nextStep: S.SENTENCE.checking,
  };
  if (!head || head.sha !== mr.sha) {
    return checking;
  }
  const pipeline = pipelineOut(
    ctx.projectWebUrl,
    { ...head, ref: head.ref ?? ctx.defaultBranch },
    ctx.defaultBranch,
  );
  if (RUNNING_STATES.includes(head.status)) {
    return { ...checking, pipeline };
  }
  if (head.status === 'failed') {
    const jobs = await pipelineJobs(ctx, head.id);
    const described = await describeFailedJobs(ctx, jobs, S.VIA_MERGE_REQUEST, {
      kind: 'merge_request',
      request: requestFailure(ctx, mr.iid),
    });
    return {
      done: true,
      state: 'failed',
      step: 'merge_request',
      mergeRequest: request,
      pipeline,
      followedCommit,
      failedJobs: described.failedJobs,
      nextStep:
        described.sentences.length > 0
          ? described.sentences.join(' ')
          : S.REQUEST_PIPELINE_FAILED_NO_JOB(
              linkText(ctx.projectWebUrl, head.web_url),
            ),
    };
  }
  if (head.status === 'canceled' || head.status === 'skipped') {
    return {
      done: true,
      state: 'blocked',
      mergeRequest: request,
      pipeline,
      followedCommit,
      nextStep: S.SENTENCE.requestPipelineEnded,
    };
  }
  if (head.status !== 'success') {
    return { ...checking, pipeline };
  }

  const blocked = (nextStep: string): Observation => ({
    done: true,
    state: 'blocked',
    mergeRequest: request,
    pipeline,
    followedCommit,
    nextStep,
  });
  switch (mr.detailed_merge_status) {
    case 'need_rebase':
      return blocked(S.SENTENCE.needRebase);
    case 'conflict':
      return blocked(S.SENTENCE.conflict);
    case 'draft_status':
      return blocked(S.SENTENCE.draft);
    default:
      break;
  }
  if (mr.merge_when_pipeline_succeeds === false) {
    return blocked(S.SENTENCE.autoMergeOff);
  }
  return {
    done: false,
    state: 'merging',
    mergeRequest: request,
    pipeline,
    followedCommit,
    nextStep: S.MERGE_STUCK(request.mergeStatus),
  };
}

/** The default-branch pipelines GitLab shows for a commit: at most one, newest first. */
async function defaultBranchPipelines(
  ctx: FailureContext,
  commit: string,
): Promise<PipelineShape[]> {
  return (
    (await ctx.gitlab.json(
      `/pipelines?ref=${encodeRef(
        ctx.defaultBranch,
      )}&sha=${commit}&order_by=id&sort=desc&per_page=1`,
      z.array(pipelineShape),
    )) ?? []
  );
}

/**
 * The newer default-branch commit, when the default branch has one that is not
 * `commit`; undefined when the newest pipeline is this one or none is visible.
 */
async function newerDefaultCommit(
  ctx: FailureContext,
  commit: string,
): Promise<string | undefined> {
  const latest = await ctx.gitlab.json(
    `/pipelines?ref=${encodeRef(
      ctx.defaultBranch,
    )}&order_by=id&sort=desc&per_page=1`,
    z.array(pipelineShape),
  );
  const next = latest?.[0];
  return next !== undefined && next.sha !== commit ? next.sha : undefined;
}

/** The main pipeline failed: its failed jobs and what to do about each. */
async function mainPipelineFailure(
  ctx: FailureContext,
  pipeline: PipelineShape,
  out: PipelineOut,
  jobs: readonly JobShape[],
  followedCommit: string | undefined,
  route: S.Route,
): Promise<Observation> {
  const described = await describeFailedJobs(ctx, jobs, route, {
    kind: 'default_branch',
    commit: pipeline.sha,
  });
  return {
    done: true,
    state: 'failed',
    step: 'main_pipeline',
    pipeline: out,
    followedCommit,
    failedJobs: described.failedJobs,
    nextStep:
      described.sentences.length > 0
        ? described.sentences.join(' ')
        : S.DEFAULT_PIPELINE_FAILED_NO_JOB(
            linkText(ctx.projectWebUrl, pipeline.web_url),
          ),
  };
}

/**
 * The pipeline succeeded, its deploy job was skipped or canceled, and no newer
 * pipeline publishes the commit: a failed deploy with no detail and no output.
 */
function deployNotRun(
  ctx: FailureContext,
  job: JobShape,
  pipeline: PipelineShape,
  out: PipelineOut,
  followedCommit: string | undefined,
): Observation {
  return {
    done: true,
    state: 'failed',
    step: 'deploy',
    pipeline: out,
    followedCommit,
    deploy: {
      commit: pipeline.sha,
      result: 'failed',
      code: 'no_detail',
      pieces: [],
    },
    failedJobs: [jobEntry(ctx, job)],
    nextStep: S.DEPLOY_NOT_RUN(linkText(ctx.projectWebUrl, job.web_url)),
  };
}

/** The main pipeline was canceled or skipped before its deploy ran. */
function mainPipelineEnded(
  ctx: FailureContext,
  pipeline: PipelineShape,
  out: PipelineOut,
  commit: string,
  followedCommit: string | undefined,
): Observation {
  return {
    done: true,
    state: 'failed',
    step: 'main_pipeline',
    pipeline: out,
    followedCommit,
    nextStep: S.DEFAULT_PIPELINE_ENDED(
      commit,
      linkText(ctx.projectWebUrl, pipeline.web_url),
    ),
  };
}

/** The default branch's pipeline for the landed commit, and its deploy job. */
async function observeDefaultBranch(
  ctx: FailureContext,
  landed: string,
  initial: S.Route,
): Promise<Observation> {
  // A followed newer commit may have come by another path, so its route is looked up again.
  let route = initial;
  let commit = landed;
  let followedCommit: string | undefined;
  const deploying = (pipeline?: PipelineOut): Observation => ({
    done: false,
    state: 'deploying',
    pipeline,
    followedCommit,
    nextStep: S.DEPLOYING(route),
  });
  for (let hop = 0; hop <= MAX_FOLLOWED_COMMITS; hop += 1) {
    const pipeline = (await defaultBranchPipelines(ctx, commit))[0];
    if (pipeline === undefined) {
      return deploying();
    }
    const out = pipelineOut(ctx.projectWebUrl, pipeline, ctx.defaultBranch);
    const jobs = await pipelineJobs(ctx, pipeline.id);
    const deployJob = newest(
      jobs.filter(job => job.name === ctx.settings.deployJobName),
    );
    // A deploy job that has not run (waiting, skipped or canceled) follows the
    // outcome of its pipeline: a failed or ended pipeline is reported as the
    // main pipeline's failure, a running one is waited for.
    const notRun =
      deployJob === undefined ||
      DEPLOY_NOT_RUN_STATES.includes(deployJob.status) ||
      DEPLOY_RUNNING_STATES.includes(deployJob.status);
    if (notRun) {
      if (pipeline.status === 'failed') {
        return mainPipelineFailure(
          ctx,
          pipeline,
          out,
          jobs,
          followedCommit,
          route,
        );
      }
      if (pipeline.status === 'canceled' || pipeline.status === 'skipped') {
        return mainPipelineEnded(ctx, pipeline, out, commit, followedCommit);
      }
      if (DEPLOY_RUNNING_STATES.includes(pipeline.status)) {
        return deploying(out);
      }
      if (deployJob === undefined) {
        return pipeline.status === 'success'
          ? {
              done: true,
              state: 'merged',
              pipeline: out,
              followedCommit,
              nextStep: noDeployJobSentence(ctx, route),
            }
          : deploying(out);
      }
      // The pipeline succeeded but its deploy did not run: a newer default
      // branch pipeline publishes this commit; without one, keep waiting.
      const next = await newerDefaultCommit(ctx, commit);
      if (next === undefined) {
        return DEPLOY_NOT_RUN_STATES.includes(deployJob.status)
          ? deployNotRun(ctx, deployJob, pipeline, out, followedCommit)
          : deploying(out);
      }
      commit = next;
      followedCommit = next;
      route = await routeOf(ctx, next);
      continue;
    }

    const via = route;
    const step = await readDeployStep(
      ctx,
      deployJob,
      pipeline,
      async () => via,
    );
    if (step.kind === 'superseded') {
      const next = await newerDefaultCommit(ctx, commit);
      if (next === undefined) {
        return deploying(out);
      }
      commit = next;
      followedCommit = next;
      route = await routeOf(ctx, next);
      continue;
    }
    if (step.kind === 'published') {
      return {
        done: true,
        state: 'published',
        pipeline: out,
        followedCommit,
        deploy: step.deploy,
        nextStep:
          step.deploy.code === 'ok'
            ? S.SENTENCE.published
            : S.SENTENCE.publishedNotVerified,
      };
    }
    return deployFailure(ctx, pipeline, followedCommit, step);
  }
  return deploying();
}

function noDeployJobSentence(ctx: FailureContext, route: S.Route): string {
  if (ctx.pieces.size > 0 || ctx.settings.acceptDeployWithoutResult) {
    return S.MERGED_NO_DEPLOY_JOB(ctx.settings.deployJobName, route);
  }
  return ctx.noPieceName ? S.MERGED_NO_PIECE_NAME(route) : S.MERGED(route);
}

function deployFailure(
  ctx: FailureContext,
  pipeline: PipelineShape,
  followedCommit: string | undefined,
  step: Extract<DeployStep, { kind: 'failed' }>,
): Observation {
  return {
    done: true,
    state: 'failed',
    step: 'deploy',
    pipeline: pipelineOut(ctx.projectWebUrl, pipeline, ctx.defaultBranch),
    followedCommit,
    deploy: step.deploy,
    failedJobs: step.failedJobs,
    nextStep: step.sentence,
  };
}

function newest(jobs: readonly JobShape[]): JobShape | undefined {
  return [...jobs].sort((a, b) => b.id - a.id)[0];
}

/**
 * Reads the request's state until it finishes or the deadline passes, polling
 * every `pollMilliseconds`. The last observation is returned as it stands.
 */
export async function waitForPublication(
  ctx: FailureContext,
  input: { commit: string; mergeRequest?: number },
  options: { clock: Clock; deadline: number; pollMilliseconds: number },
): Promise<WaitOutput> {
  let last: Observation | undefined;
  for (;;) {
    let observation: Observation;
    try {
      observation = await observeCommit(ctx, input);
    } catch (error) {
      // A GitLab request cut short by the deadline is not an outage: the last
      // complete observation is still the answer, and the call returns it.
      if (last !== undefined && options.clock.now() >= options.deadline) {
        return toWaitOutput(last, input.commit);
      }
      throw error;
    }
    last = observation;
    if (
      observation.done ||
      options.clock.now() + options.pollMilliseconds >= options.deadline
    ) {
      return toWaitOutput(observation, input.commit);
    }
    await options.clock.sleep(options.pollMilliseconds);
  }
}

export function toWaitOutput(
  observation: Observation,
  commit: string,
): WaitOutput {
  return {
    done: observation.done,
    state: observation.state,
    ...(observation.step !== undefined ? { step: observation.step } : {}),
    commit,
    ...(observation.followedCommit !== undefined
      ? { followedCommit: observation.followedCommit }
      : {}),
    ...(observation.mergeRequest !== undefined
      ? { mergeRequest: observation.mergeRequest }
      : {}),
    ...(observation.pipeline !== undefined
      ? { pipeline: observation.pipeline }
      : {}),
    ...(observation.failedJobs !== undefined
      ? { failedJobs: observation.failedJobs }
      : {}),
    ...(observation.deploy !== undefined ? { deploy: observation.deploy } : {}),
    nextStep: observation.nextStep,
  };
}
