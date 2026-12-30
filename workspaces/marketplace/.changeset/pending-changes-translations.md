---
'devportal-pending-changes': minor
'devportal-pending-changes-dynamic': minor
---

The texts of the pending-changes button follow the language of the portal, in English, German, Spanish, French, Italian, Japanese and Portuguese. To turn the translations on, add this to the configuration of the package:

```yaml
dynamicPlugins:
  frontend:
    devportal.pending-changes:
      translationResources:
        - importName: pendingChangesTranslations
          ref: pendingChangesTranslationRef
```

Without the entry, the button stays in English.
