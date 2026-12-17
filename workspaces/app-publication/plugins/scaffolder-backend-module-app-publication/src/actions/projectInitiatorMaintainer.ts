import { createTemplateAction } from '@backstage/plugin-scaffolder-node';
import {
  addInitiatorAsMaintainer,
  type InitiatorMaintainerDependencies,
  parseProjectAddress,
  projectPath,
} from '../initiatorMaintainer';

export const INITIATOR_MAINTAINER_ACTION_ID =
  'gitlab:project:add-initiator-as-maintainer';

export function createProjectInitiatorMaintainerAction(
  deps: InitiatorMaintainerDependencies,
) {
  return createTemplateAction({
    id: INITIATOR_MAINTAINER_ACTION_ID,
    description:
      "Makes the person who ran the template a Maintainer of the GitLab project this run created. It acts only on a project that sits directly in a group on the portal's list, that the portal's GitLab user created, and that holds at most one commit. A person who already has Maintainer or Owner there is left as they are. It never grants Owner and never adds anyone else.",
    schema: {
      input: z =>
        z
          .object({
            repoUrl: z.string({
              description:
                'The repoUrl the publish:gitlab step of this run created the project from, <host>?owner=<group>&repo=<project>.',
            }),
          })
          .strict(),
      output: z =>
        z.object({
          status: z.enum(['added', 'already']),
          username: z.string(),
          projectPath: z.string(),
        }),
    },
    async handler(ctx) {
      // A refused repoUrl is never repeated: only the path of one that parsed is logged.
      let path: string | undefined;
      try {
        const address = parseProjectAddress(ctx.input.repoUrl);
        path = projectPath(address);
        const result = await addInitiatorAsMaintainer(deps, {
          address,
          credentials: await ctx.getInitiatorCredentials(),
        });
        ctx.output('status', result.status);
        ctx.output('username', result.username);
        ctx.output('projectPath', result.projectPath);
        ctx.logger.info(
          result.status === 'added'
            ? `${result.username} is now a Maintainer of ${result.projectPath}`
            : `${result.username} already had Maintainer or Owner on ${result.projectPath}; nothing changed`,
        );
      } catch (error) {
        ctx.logger.error(
          `No one was made a Maintainer${
            path === undefined ? '' : ` of ${path}`
          }: ${error instanceof Error ? error.message : 'unknown error'}`,
        );
        throw error;
      }
    },
  });
}
