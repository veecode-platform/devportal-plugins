# @veecode-platform/backstage-plugin-kong-service-manager-common

## 1.5.5

### Patch Changes

- The Kong plugins run on Backstage 1.54.9 with the checks of the 1.6 releases, and of 1.3.0 of the scaffolder module.

  Without `kong.plugins.read`, the Plugins tab and the plugins of a route name the missing permission and do not call the backend. The Service and Routes tabs keep working. A `403` of the backend names the permission that it requires.

  What to configure when you come from 1.5.x, or from 1.2.0 of the scaffolder module:

  - `deckCommand` of `veecode:kong:deck:sync` accepts `deck gateway sync` only. List any other command that your templates pass in `scaffolder.actions.veecode.kong.deck.allowedSyncCommands`.
  - A promotion requires a chart that attaches the plugin. If your charts are attached from outside, set `kong.promotion.requireAttachment: false`.
