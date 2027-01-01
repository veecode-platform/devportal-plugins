# @veecode-platform/backstage-plugin-kong-service-manager

## 2.0.1

### Patch Changes

- Show one message with the name of the missing permission on each tab, and send no request that the person is not allowed to make.

## 2.0.0

### Major Changes

- The exports of the old frontend system move from the package root to `./legacy`. The root keeps the plugin of the new frontend system as the default export, and what both systems use.

  **Breaking.** An app on the old frontend system changes the import path:

  ```diff
  - import { KongServiceManagerContent } from '@veecode-platform/backstage-plugin-kong-service-manager';
  + import { KongServiceManagerContent } from '@veecode-platform/backstage-plugin-kong-service-manager/legacy';
  ```

  In a dynamic plugin configuration of the old system, add `module: Legacy` next to the `importName` of each export listed below.

  Moved: `KongInstancePickerExtension`, `KongServiceManagerContent`, `kongServiceManagerPlugin`. A portal on the new frontend system needs no change.

## 1.7.0

### Minor Changes

- The Kong plugins run on Backstage 1.54.9 with the checks of the 1.6 releases, and of 1.3.0 of the scaffolder module.

  Without `kong.plugins.read`, the Plugins tab and the plugins of a route name the missing permission and do not call the backend. The Service and Routes tabs keep working. A `403` of the backend names the permission that it requires.

  What to configure when you come from 1.5.x, or from 1.2.0 of the scaffolder module:

  - `deckCommand` of `veecode:kong:deck:sync` accepts `deck gateway sync` only. List any other command that your templates pass in `scaffolder.actions.veecode.kong.deck.allowedSyncCommands`.
  - A promotion requires a chart that attaches the plugin. If your charts are attached from outside, set `kong.promotion.requireAttachment: false`.

### Patch Changes

- Updated dependencies
  - @veecode-platform/backstage-plugin-kong-service-manager-common@1.5.5

## 1.6.0

### Minor Changes

- 229607b: A portal that installs the plugin as a dynamic plugin can turn on the Portuguese texts of the Kong tab: the package exports `kongServiceManagerTranslationRef`, and the texts answer to the language `pt` as well as `pt-BR`. Add the entry below. Without it, the tab stays in English.

  ```yaml
  dynamicPlugins:
    frontend:
      veecode-platform.backstage-plugin-kong-service-manager:
        translationResources:
          - importName: kongServiceManagerTranslations
            ref: kongServiceManagerTranslationRef
  ```

- 1fd80e4: The promotion merge request and the review dialog say what the merge does: the portal removes the experimental plugin
  when the merge request is merged, and the route runs without the plugin until the chart is deployed. The behaviour is the
  same as before.
- a1ece64: The introduction of the Kong tab mentions promotion to code only when the backend can promote: `kong.promotion.enabled` is on and `helm` is
  available. For an entity that cannot be promoted, the reason names the missing `gitlab.com/project-slug` annotation and
  says that promotion supports GitLab only.

  The sentence about promotion moved from the translation key `homepage.intro` to `homepage.introPromotion`. If you override
  `homepage.intro`, remove that sentence from your text.

## 1.5.5

### Patch Changes

- Translations reach the dynamic portal: the app translations module is now the default export of a second exposed module, `./translations`; the Portuguese messages also answer to the `pt` language code, the one the portal offers.
