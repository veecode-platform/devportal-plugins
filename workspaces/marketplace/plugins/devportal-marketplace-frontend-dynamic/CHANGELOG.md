# devportal-marketplace-frontend-dynamic

## 0.5.2

### Patch Changes

- Updated dependencies
  - devportal-marketplace-frontend@0.7.0

## 0.5.1

### Patch Changes

- Updated dependencies
  - devportal-marketplace-frontend@0.6.0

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
  - devportal-marketplace-frontend@0.5.0

## 0.4.2

### Patch Changes

- Saving from the package page keeps the first list of the configuration. The page removed its first dash, so a configuration with a list, such as the Azure DevOps organizations, reached the backend as invalid YAML (#120).

- Updated dependencies
  - devportal-marketplace-frontend@0.4.2

## 0.4.1

### Patch Changes

- The missing-variable warning reads in Portuguese when the portal is in Portuguese, and the dynamic package exposes the Marketplace translations to the app as `./translations`. Before, no Marketplace translation reached a 4.x portal.

  Enabling a plugin from the menu of its page, or a package from the "Installed packages" list, shows the same warning as the installation when the backend refuses it.

  The alerts and the empty catalog page link to the VeeCode documentation instead of Red Hat's.

- Updated dependencies
  - devportal-marketplace-frontend@0.4.1

## 0.4.0

### Minor Changes

- e2eb196: The buttons that the Marketplace shows when it has no plugins to list now go to the VeeCode DevPortal documentation. The new optional setting `extensions.documentationUrl` replaces the address of both buttons.
- 686b6ad: A portal without `extensions.installation.saveToSingleFile.file` now says so. The change is still stored in the database. The backend logs a warning when it starts, each change shows on the screen that no installation file is written, and the answer of the four write routes has the key in `warnings.missingConfigurationKey`. A portal that sets the key sees no difference.
- 85fba22: Installing, enabling or configuring a plugin now warns when its configuration reads an environment variable that the portal process does not have. The change is stored as before. The screen and the backend log name the variables, and the answer of the four write routes has them in `warnings.missingEnvironmentVariables`. `${NAME:-fallback}` with a fallback and the escaped `$${NAME}` give no warning. When the stored configuration cannot be read for this check, the change still counts as done, and the backend log says so.

### Patch Changes

- c12d263: The text that the Marketplace shows when its backend does not answer names the right package, `devportal-marketplace-backend`, in every language.
- 43aaeaf: `GET /api/extensions/loaded-plugins` and `GET /api/extensions/pending-changes` check the permission `extensions.plugin.configuration.read`, which the Marketplace already uses for the stored configuration. A conditional decision returns only the packages of the plugins that match it.

  In a portal with the permission framework turned on, a user without this permission no longer sees the loaded plugins, the pending and failed states on the plugin cards, or the pending-changes button in the header. The catalog stays open. To bring them back, give `extensions.plugin.configuration.read` (action `read`) to the role. A portal without the permission framework works as before.

  After a refusal, the button does not ask the backend again until the page is loaded again.

  The "Installed packages" tab shows no count when it cannot read the list, and the table shows the reason.

- 5766bf2: When the backend refuses to install, enable or disable a plugin, the plugin card and the plugin page show the reason. The menu of the plugin page goes back to the state before the click.
- Updated dependencies [e2eb196]
- Updated dependencies [c12d263]
- Updated dependencies [43aaeaf]
- Updated dependencies [686b6ad]
- Updated dependencies [85fba22]
- Updated dependencies [5766bf2]

  - devportal-marketplace-frontend@0.4.0

- Refuse a plugin or package configuration that reads environment variables the portal pod does not have. Saving it (`POST /plugin/:namespace/:name/configuration`, `POST /package/:namespace/:name/configuration`) and installing it from the card or the enable toggle (`PATCH .../configuration/disable` with `disabled: false`, which stores the package's first `appConfigExamples` entry) look for every `${NAME}` in the values of the enabled entries; when any variable is missing from the process the route answers 400 `InputError` with the names only, never values, and stores nothing. Before, such a configuration was stored and kept the portal from starting at the next restart. `${NAME:-fallback}` passes when the fallback is not empty and `$${NAME}` is a literal, as in `@backstage/config-loader`; values typed in the editor without `${...}` pass.

  The alert that blocks Install on the install page, the package edit page and the plugin card now names the missing variables, says that a variable added to the pod is only read after the restart, that passwords, tokens and client secrets go in pod variables and never in the editor (its content is stored in plain text), and links the plugin source code. English plus the de, es, fr, it and ja translations.

- Updated dependencies
- Updated dependencies
  - devportal-marketplace-frontend@0.4.0

## 0.3.2

### Patch Changes

- Align the dynamic wrapper with `devportal-marketplace-frontend` at 0.3.2, so the Marketplace artifact ships the YAML syntax check on plugin install under the same version as its base package.
- Updated dependencies [478d087]
  - devportal-marketplace-frontend@0.3.2

## 0.3.1

### Patch Changes

- Align the dynamic wrapper with `devportal-marketplace-frontend` at 0.3.1, so the Marketplace card artifact ships the pending-chip and confirm-click fixes under the same version as its base package.
- Updated dependencies [2b2c521]
  - devportal-marketplace-frontend@0.3.1

## 0.3.0

### Minor Changes

- 9ec789d: Align the dynamic wrapper with `devportal-marketplace-frontend` at 0.3.0, so the wrapper and its base package are published under one version.

### Patch Changes

- Updated dependencies [9ec789d]
  - devportal-marketplace-frontend@0.3.0

## 0.2.0

### Minor Changes

- bf8abf2: Align the dynamic wrapper with `devportal-marketplace-frontend` at 0.2.0, so the wrapper and its base package are published under one version.

### Patch Changes

- Updated dependencies [0df26c6]
  - devportal-marketplace-frontend@0.2.0
