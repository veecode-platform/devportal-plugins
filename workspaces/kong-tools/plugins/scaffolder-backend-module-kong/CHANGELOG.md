# @veecode-platform/plugin-scaffolder-backend-module-kong

## 1.4.0

### Minor Changes

- The Kong plugins run on Backstage 1.54.9 with the checks of the 1.6 releases, and of 1.3.0 of the scaffolder module.

  Without `kong.plugins.read`, the Plugins tab and the plugins of a route name the missing permission and do not call the backend. The Service and Routes tabs keep working. A `403` of the backend names the permission that it requires.

  What to configure when you come from 1.5.x, or from 1.2.0 of the scaffolder module:

  - `deckCommand` of `veecode:kong:deck:sync` accepts `deck gateway sync` only. List any other command that your templates pass in `scaffolder.actions.veecode.kong.deck.allowedSyncCommands`.
  - A promotion requires a chart that attaches the plugin. If your charts are attached from outside, set `kong.promotion.requireAttachment: false`.

## 1.3.0

### Minor Changes

- 1b6e688: `veecode:kong:deck:sync` checks `deckCommand` and `kongConfigPath`:

  - `deckCommand` accepts `deck gateway sync` only. If a template passes another command, such as `deck gateway apply`, add
    it to `scaffolder.actions.veecode.kong.deck.allowedSyncCommands`, together with `deck gateway sync` if other templates
    use it. The generate action has the same kind of list, `allowedCommands`, now documented.
  - `kongConfigPath` stays inside the workspace and has no spaces, quotes, wildcards or shell characters. To sync several
    files, pass their folder instead of a pattern such as `kong/*.yaml`.

- 8244c07: The tag that `veecode:kong:deck:sync` selects when a template gives no `deckTag` is now a setting:
  `scaffolder.actions.veecode.kong.deck.defaultSyncTag`. Without it the tag is still `veecode-default`, and
  `deckTag: ''` still selects no tag. The task log shows the tag in use.

### Patch Changes

- a07d36f: The deck actions (`veecode:kong:deck:generate`, `:sync` and `:ping`) check the values that reach the command line:

  - `deckFlags` takes one line. A line break at the end, such as the one a YAML block leaves, is ignored. A template that
    splits `deckFlags` over several lines must put them on one line, or use the YAML folded style (`>`).
  - `kongAddr` takes one address without white space. Extra options go in `deckFlags`.
  - With `kongInstance`, `deckFlags` no longer accepts the options that set the address or the headers: `--kong-addr`,
    `--headers`, `--kong-admin-token`, `--config` and `--konnect-*`. It does not accept braces either. The registered
    instance provides both values. A template that needs its own uses `kongAddr` instead of `kongInstance`.

- 7ceeace: The package declares its dependency on `@backstage/config`.
- 0a91267: The deck actions replace Kong credentials with `[redacted]` in the task log, in the error, and in the `syncResult` and
  `pingResult` outputs. deck still receives the same headers. Nothing to configure.

## 1.2.0

### Minor Changes

- `veecode:kong:deck:sync` accepts only the deck commands listed in
  `scaffolder.actions.veecode.kong.deck.allowedSyncCommands` (default: `deck gateway sync`), as
  `veecode:kong:deck:generate` already did with `allowedCommands`. Before, any `deckCommand` given by a template ran
  in a shell on the backend.
- `kongConfigPath` must be relative, stay inside the task workspace and carry no shell metacharacters, quotes or spaces.
- Published as a dynamic plugin of DevPortal 4.x (Backstage 1.54.9). The backend image must carry the `deck` CLI:
  the DevPortal 4.x image does not (the 3.x one shipped deck 1.59.1). Version 1.2.0 because 1.1.0 is already on npm.
