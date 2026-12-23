import type { ActionsRegistryService } from '@backstage/backend-plugin-api/alpha';
import { z } from 'zod/v3';
import { type Zod, failedJobOutput } from '../outputs';
import {
  MAX_FAILED_CHECKS,
  COMMIT_CHECKS_STATES,
  type CommitChecksDependencies,
  readCommitChecks,
} from '../commitChecks';

export const GET_COMMIT_CHECKS = 'get-commit-checks';

const COMMIT_PATTERN = /^[0-9a-f]{40}$/;

const commitChecksInput = z
  .object({ repository: z.string(), commit: z.string() })
  .strict();

function commitChecksOutput(zod: Zod) {
  return zod.object({
    done: zod
      .boolean()
      .describe(
        'False while the change is still being checked or merged: call again in about 30 seconds.',
      ),
    state: zod
      .enum(COMMIT_CHECKS_STATES)
      .describe(
        'checking: still running or about to merge. failed: the automatic checks refused the commit. blocked: the request does not merge by itself. merged: the commit is on the default branch. closed: the request was closed. outdated: the request ends at another commit.',
      ),
    nextStep: zod
      .string()
      .describe('What to do now, or what to tell the person, in plain words.'),
    mergeRequest: zod
      .object({
        iid: zod.number(),
        state: zod.string(),
        webUrl: zod.string().optional(),
      })
      .optional(),
    pipeline: zod
      .object({
        id: zod.number(),
        status: zod.string(),
        webUrl: zod.string().optional(),
      })
      .optional(),
    failedChecks: zod
      .array(failedJobOutput(zod))
      .max(MAX_FAILED_CHECKS)
      .optional(),
  });
}

/**
 * Registers get-commit-checks, which the portal's MCP server exposes as a tool:
 * one read of where a commit pushed to a GitLab project stands.
 */
export function registerCommitChecksAction(
  actionsRegistry: ActionsRegistryService,
  deps: CommitChecksDependencies,
): void {
  actionsRegistry.register({
    name: GET_COMMIT_CHECKS,
    title: 'Get the checks of a pushed commit',
    description:
      "Reads, once, where a commit pushed to a GitLab project stands: its merge request into the default branch, the automatic checks of that commit with the end of each failed check's log, and whether it reached the default branch. It returns done, one state and the next step. Call it again about 30 seconds later while done is false. It never waits and never changes anything. It reads only projects of the groups the portal lists, for a person with the Developer role or higher in the project.",
    schema: {
      input: zod =>
        zod
          .object({
            repository: zod.string({
              description:
                'The repository address, exactly as git remote get-url origin prints it.',
            }),
            commit: zod
              .string({
                description:
                  'The full SHA of the pushed commit, as git rev-parse HEAD prints it.',
              })
              .regex(COMMIT_PATTERN),
          })
          .strict(),
      output: zod => commitChecksOutput(zod),
    },
    attributes: { readOnly: true, idempotent: true },
    async action({ input, credentials }) {
      const parsed = commitChecksInput.parse(input);
      const output = await readCommitChecks(deps, parsed, credentials);
      return { output };
    },
  });
}
