# devportal-pending-changes

## 0.3.0

### Minor Changes

- c71b022: The texts of the pending-changes button follow the language of the portal, in English, German, Spanish, French, Italian, Japanese and Portuguese. To turn the translations on, add this to the configuration of the package:

  ```yaml
  dynamicPlugins:
    frontend:
      devportal.pending-changes:
        translationResources:
          - importName: pendingChangesTranslations
            ref: pendingChangesTranslationRef
  ```

  Without the entry, the button stays in English.

### Patch Changes

- 43aaeaf: `GET /api/extensions/loaded-plugins` and `GET /api/extensions/pending-changes` check the permission `extensions.plugin.configuration.read`, which the Marketplace already uses for the stored configuration. A conditional decision returns only the packages of the plugins that match it.

  In a portal with the permission framework turned on, a user without this permission no longer sees the loaded plugins, the pending and failed states on the plugin cards, or the pending-changes button in the header. The catalog stays open. To bring them back, give `extensions.plugin.configuration.read` (action `read`) to the role. A portal without the permission framework works as before.

  After a refusal, the button does not ask the backend again until the page is loaded again.

  The "Installed packages" tab shows no count when it cannot read the list, and the table shows the reason.

- The list of pending changes shows only the name of a package that is referenced by image digest. It showed the digest too.

## 0.2.0

### Minor Changes

- 0df26c6: Add `failedInstalls` to `PendingChangesResponse`: the stored package of each enabled plugin that did not load and has not changed since the backend started. `PendingChangesClient` returns an empty list when the backend omits the field or answers with an error status.
