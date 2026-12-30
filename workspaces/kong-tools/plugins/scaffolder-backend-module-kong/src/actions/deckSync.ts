import { resolveSafeChildPath } from '@backstage/backend-plugin-api';
import { createTemplateAction } from '@backstage/plugin-scaffolder-node';
import { Config } from '@backstage/config';
import { exec } from 'child_process';
import { promisify } from 'util';
import { join } from 'path';
import { assertFlagsKeepInstance, redactCredentials, resolveKongInstance } from './kongConfig';

const execAsync = promisify(exec);

/**
 * Creates a `veecode:kong:deck:sync` Scaffolder action.
 *
 * @remarks
 *
 * This action uses the deck CLI tool to sync a Kong declarative configuration
 * to a Kong Gateway instance.
 *
 * @public
 */
export function createDeckSyncAction(options: { config: Config }) {
  return createTemplateAction({
    id: 'veecode:kong:deck:sync',
    description: 'Syncs a Kong YAML configuration to Kong Gateway using deck',
    schema: {
      input: {
        kongConfigPath: z =>
          z.string({
            description: 'The path to the Kong YAML file to sync (relative to workspace)',
          }).optional().default('kong.yaml'),
        deckCommand: z =>
          z.string({
            description: 'The deck command to run. Allowed values: scaffolder.actions.veecode.kong.deck.allowedSyncCommands',
          }).optional().default('deck gateway sync'),
        kongInstance: z =>
          z.string({
            description: 'Kong instance ID from kong.instances config (takes priority over kongAddr)',
          }).optional(),
        kongAddr: z =>
          z.string({
            description: 'Kong Admin API address (if not provided, deck uses its own defaults/env vars)',
          }).optional(),
        deckFlags: z =>
          z.string({
            description: 'Additional flags to pass to deck command',
          }).optional().default(''),
        deckTag: z =>
          z.string({
            description:
              'Tag to filter Kong entities (passed to --select-tag). Without it: scaffolder.actions.veecode.kong.deck.defaultSyncTag, then veecode-default. An empty string selects every entity',
          }).optional(),
      },
      output: {
        syncResult: z =>
          z.string({
            description: 'Result message from the sync operation',
          }),
      },
    },
    async handler(ctx) {
      const {
        kongConfigPath = 'kong.yaml',
        deckCommand = 'deck gateway sync',
        kongInstance,
        kongAddr,
        deckFlags: rawDeckFlags = '',
        deckTag: deckTagInput
      } = ctx.input;

      ctx.logger.info('Starting Kong deck sync operation');

      // Resolve Kong connection: kongInstance > kongAddr > env vars
      let resolvedAddr = kongAddr?.trim();
      let resolvedHeaders = '';
      const redact = (text: string) =>
        redactCredentials(text, resolvedHeaders, `${deckCommand} ${rawDeckFlags}`);

      if (kongInstance) {
        const resolved = resolveKongInstance(options.config, kongInstance);
        resolvedAddr = resolved.kongAddr;
        resolvedHeaders = resolved.headers;
        ctx.logger.info(redact(`Resolved Kong instance '${kongInstance}' → ${resolvedAddr}`));
      } else if (resolvedAddr) {
        ctx.logger.info(redact(`Using Kong Admin API at: ${resolvedAddr}`));
      } else {
        ctx.logger.info('Using deck default Kong Admin API address (from env vars like DECK_KONG_ADDR or defaults)');
      }

      // Validate deckCommand to prevent command injection: the command runs in a shell, so only
      // the commands listed in config (default: deck gateway sync) are accepted, as generate does.
      const allowedSyncCommands = options.config.getOptionalStringArray(
        'scaffolder.actions.veecode.kong.deck.allowedSyncCommands',
      ) ?? ['deck gateway sync'];
      if (!allowedSyncCommands.includes(deckCommand)) {
        throw new Error(
          `Invalid deck command. Allowed commands: ${allowedSyncCommands.join(', ')}. The setting scaffolder.actions.veecode.kong.deck.allowedSyncCommands lists them.`,
        );
      }

      // Validate kongConfigPath: inside the workspace, and without characters that the shell expands
      if (/[;|&$`()<>{}*?[\]'"\\\s]/.test(kongConfigPath)) {
        throw new Error('kongConfigPath contains forbidden characters (shell metacharacters, wildcards, quotes or spaces)');
      }
      const configPath = resolveSafeChildPath(ctx.workspacePath, join('.', kongConfigPath));

      const deckTag =
        deckTagInput ??
        options.config.getOptionalString('scaffolder.actions.veecode.kong.deck.defaultSyncTag') ??
        'veecode-default';
      if (deckTagInput === undefined) {
        ctx.logger.info(
          `No deckTag given: syncing only the entities tagged '${deckTag}'. The setting scaffolder.actions.veecode.kong.deck.defaultSyncTag changes this tag.`,
        );
      }

      // Validate deckTag to prevent command injection
      if (deckTag && !/^[a-zA-Z0-9._-]+$/.test(deckTag)) {
        throw new Error('Invalid tag format. Only alphanumeric characters, dots, hyphens, and underscores are allowed.');
      }

      // Validate deckFlags to prevent command injection - block shell metacharacters and line breaks
      const deckFlags = rawDeckFlags.trim();
      if (/[;|&$`()<>\r\n]/.test(deckFlags)) {
        throw new Error('deckFlags contains forbidden shell metacharacters (;|&$`()<>) or a line break');
      }
      if (kongInstance) {
        assertFlagsKeepInstance(deckFlags);
      }

      // Validate kongAddr to prevent command injection
      if (resolvedAddr && /[;|&$`()<>\s]/.test(resolvedAddr)) {
        throw new Error('kongAddr contains forbidden shell metacharacters (;|&$`()<>) or white space');
      }

      try {
        ctx.logger.info(`Kong configuration file: ${configPath}`);

        // Construct the deck command
        const tagFlag = deckTag ? `--select-tag ${deckTag}` : '';
        const addrFlag = resolvedAddr ? `--kong-addr ${resolvedAddr}` : '';
        const headersFlag = resolvedHeaders ? `--headers "${resolvedHeaders}"` : '';
        const fullCommand = `${deckCommand} ${configPath} ${addrFlag} ${headersFlag} ${tagFlag} ${deckFlags}`.trim();
        
        ctx.logger.info(redact(`Executing deck command: ${fullCommand}`));
        
        // Execute deck command
        try {
          const { stdout, stderr } = await execAsync(fullCommand);
          
          if (stdout) {
            ctx.logger.info(redact(`deck stdout: ${stdout}`));
          }
          if (stderr) {
            ctx.logger.warn(redact(`deck stderr: ${stderr}`));
          }

          const resultMessage = redact(stdout) || 'Sync completed successfully';
          ctx.output('syncResult', resultMessage);
          ctx.logger.info('Kong configuration synced successfully');

        } catch (error: any) {
          const message = redact(error.message);
          ctx.logger.error(`deck sync command failed: ${message}`);
          throw new Error(`Failed to execute deck sync command: ${message}`);
        }

      } catch (error: any) {
        ctx.logger.error(`Error syncing Kong configuration: ${error.message}`);
        throw error;
      }
    },
  });
}
