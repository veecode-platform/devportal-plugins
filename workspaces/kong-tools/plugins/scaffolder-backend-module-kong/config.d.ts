export interface Config {
  scaffolder?: {
    actions?: {
      veecode?: {
        kong?: {
          deck?: {
            /**
             * The values `deckCommand` accepts in `veecode:kong:deck:generate`.
             * @default ["deck file openapi2kong"]
             */
            allowedCommands?: string[];
            /**
             * The values `deckCommand` accepts in `veecode:kong:deck:sync`.
             * @default ["deck gateway sync"]
             */
            allowedSyncCommands?: string[];
            /**
             * The tag `veecode:kong:deck:sync` passes to `--select-tag` when
             * the template gives no `deckTag`. The sync creates, updates and
             * deletes only the entities with this tag.
             * @default "veecode-default"
             */
            defaultSyncTag?: string;
          };
        };
      };
    };
  };
}
