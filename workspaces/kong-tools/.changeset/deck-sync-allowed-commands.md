---
'@veecode-platform/plugin-scaffolder-backend-module-kong': minor
---

`veecode:kong:deck:sync` checks `deckCommand` and `kongConfigPath`:

- `deckCommand` accepts `deck gateway sync` only. If a template passes another command, such as `deck gateway apply`, add
  it to `scaffolder.actions.veecode.kong.deck.allowedSyncCommands`, together with `deck gateway sync` if other templates
  use it. The generate action has the same kind of list, `allowedCommands`, now documented.
- `kongConfigPath` stays inside the workspace and has no spaces, quotes, wildcards or shell characters. To sync several
  files, pass their folder instead of a pattern such as `kong/*.yaml`.
