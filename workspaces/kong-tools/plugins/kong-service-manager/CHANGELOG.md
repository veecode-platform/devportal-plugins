# @veecode-platform/backstage-plugin-kong-service-manager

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
