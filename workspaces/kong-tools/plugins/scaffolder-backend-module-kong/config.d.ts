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
          };
        };
      };
    };
  };
}
