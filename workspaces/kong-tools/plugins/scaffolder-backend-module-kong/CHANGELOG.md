# @veecode-platform/plugin-scaffolder-backend-module-kong

## 1.2.0

### Minor Changes

- `veecode:kong:deck:sync` accepts only the deck commands listed in
  `scaffolder.actions.veecode.kong.deck.allowedSyncCommands` (default: `deck gateway sync`), as
  `veecode:kong:deck:generate` already did with `allowedCommands`. Before, any `deckCommand` given by a template ran
  in a shell on the backend.
- `kongConfigPath` must be relative, stay inside the task workspace and carry no shell metacharacters, quotes or spaces.
- Published as a dynamic plugin of DevPortal 4.x (Backstage 1.54.9). The backend image must carry the `deck` CLI:
  the DevPortal 4.x image does not (the 3.x one shipped deck 1.59.1). Version 1.2.0 because 1.1.0 is already on npm.
