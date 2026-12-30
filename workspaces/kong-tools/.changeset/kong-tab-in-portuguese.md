---
'@veecode-platform/backstage-plugin-kong-service-manager': patch
---

A portal that installs the plugin as a dynamic plugin can turn on the Portuguese texts of the Kong tab: the package exports `kongServiceManagerTranslationRef`, and the texts answer to the language `pt` as well as `pt-BR`. Add the entry below. Without it, the tab stays in English.

```yaml
dynamicPlugins:
  frontend:
    veecode-platform.backstage-plugin-kong-service-manager:
      translationResources:
        - importName: kongServiceManagerTranslations
          ref: kongServiceManagerTranslationRef
```
