# devportal-pending-changes-dynamic

## 0.6.0

### Minor Changes

- The exports of the old frontend system move from the package root to `./legacy`. The root keeps the plugin of the new frontend system as the default export, and what both systems use.

  **Breaking.** An app on the old frontend system changes the import path:

  ```diff
  - import { PendingChangesButton } from 'devportal-pending-changes';
  + import { PendingChangesButton } from 'devportal-pending-changes/legacy';
  ```

  In a dynamic plugin configuration of the old system, add `module: Legacy` next to the `importName` of each export listed below.

  Moved: `PendingChangesButton`, `pendingChangesPlugin`. A portal on the new frontend system needs no change.

### Patch Changes

- Updated dependencies
  - devportal-pending-changes@0.5.0

## 0.5.0

### Minor Changes

- The Marketplace runs on Backstage 1.54.9 with the checks and the warnings of the 3.x line.

  - A change whose configuration reads an environment variable that the portal does not have is stored, and no longer refused. The screen and the backend log name the variables, and the screen says to set them before the restart and not to type passwords in the editor.
  - The list of loaded plugins, the status on the plugin cards and the pending-changes button check `extensions.plugin.configuration.read`. The catalog stays open.
  - `extensions.installation.enabled: false` turns off installation in the backend too.
  - An installation file that cannot be read turns installation off and is left untouched. The portal still starts.
  - The texts of the pending-changes button follow the language of the portal.

  What to configure when you come from 0.4.x:

  - With `permission.enabled: true`, grant `extensions.plugin.configuration.read` (action `read`) to the roles that see installed plugins and the pending-changes button.
  - Before you restart the portal after an install, set the variables that the warning names, or disable the plugin.
  - Optional: `extensions.documentationUrl` sets the address of the buttons that appear when the Marketplace has no plugins to list.

  Install the packages of this version together.

### Patch Changes

- Updated dependencies
  - devportal-pending-changes@0.4.0

## 0.4.0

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

- Updated dependencies [43aaeaf]
- Updated dependencies [c71b022]
  - devportal-pending-changes@0.3.0

## 0.3.0

### Minor Changes

- 9ec789d: Publish the dynamic wrapper at 0.3.0 together with the marketplace backend and the marketplace frontend wrapper. The wrapper has no code change.

## 0.2.0

### Minor Changes

- bf8abf2: Align the dynamic wrapper with `devportal-pending-changes` at 0.2.0, so the wrapper and its base package are published under one version.

### Patch Changes

- Updated dependencies [0df26c6]
  - devportal-pending-changes@0.2.0
