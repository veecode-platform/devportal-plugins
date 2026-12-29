# devportal-marketplace-frontend

## 0.4.2

### Patch Changes

- Saving from the package page keeps the first list of the configuration. The page removed its first dash, so a configuration with a list, such as the Azure DevOps organizations, reached the backend as invalid YAML (#120).

## 0.4.1

### Patch Changes

- The missing-variable warning reads in Portuguese when the portal is in Portuguese, and the dynamic package exposes the Marketplace translations to the app as `./translations`. Before, no Marketplace translation reached a 4.x portal.

  Enabling a plugin from the menu of its page, or a package from the "Installed packages" list, shows the same warning as the installation when the backend refuses it.

  The alerts and the empty catalog page link to the VeeCode documentation instead of Red Hat's.

## 0.4.0

### Minor Changes

- Refuse a plugin or package configuration that reads environment variables the portal pod does not have. Saving it (`POST /plugin/:namespace/:name/configuration`, `POST /package/:namespace/:name/configuration`) and installing it from the card or the enable toggle (`PATCH .../configuration/disable` with `disabled: false`, which stores the package's first `appConfigExamples` entry) look for every `${NAME}` in the values of the enabled entries; when any variable is missing from the process the route answers 400 `InputError` with the names only, never values, and stores nothing. Before, such a configuration was stored and kept the portal from starting at the next restart. `${NAME:-fallback}` passes when the fallback is not empty and `$${NAME}` is a literal, as in `@backstage/config-loader`; values typed in the editor without `${...}` pass.

  The alert that blocks Install on the install page, the package edit page and the plugin card now names the missing variables, says that a variable added to the pod is only read after the restart, that passwords, tokens and client secrets go in pod variables and never in the editor (its content is stored in plain text), and links the plugin source code. English plus the de, es, fr, it and ja translations.

### Patch Changes

- The editor of the install page and of the package edit page fills its card with any theme. With a theme that does not make every `Card` a flex column, such as the VeeCode theme, it was 5 px tall and the configuration could not be read or changed.
- The "View documentation" button of the alert shown when installation is disabled in production opens the DevPortal page on installing plugins through the Marketplace instead of the Red Hat Developer Hub documentation.

## 0.3.2

### Patch Changes

- 478d087: Reject YAML with a syntax error when a plugin is installed or its configuration is saved. The install page no longer sends it and shows the line and column of the first error; `POST /plugin/:namespace/:name/configuration` answers 400 with the same position. Before, the page re-serialized whatever the parser recovered, so a mis-indented key, an unclosed quote or a tab could be stored as a different configuration than the one typed.

## 0.3.1

### Patch Changes

- 2b2c521: Poll the pending-changes query while Marketplace cards are mounted so the Pending install and Pending removal chips appear once the backend exposes the new row. Stop confirm-dialog clicks from bubbling to the card so confirming an install or uninstall no longer opens the plugin details drawer.

## 0.3.0

### Minor Changes

- 9ec789d: Derive a plugin card's installed state from the statuses of its Package entities, which follow a restart at once, instead of the Plugin entity's `installStatus`, which lags behind. A default plugin that was uninstalled now shows "Install" instead of "Built-in" and "Disable". "Built-in" stays for a loaded plugin that has no packages. The card now fetches the plugin's packages for every card, not only after a failed install.

## 0.2.0

### Minor Changes

- 0df26c6: Show a red "Failed to load" chip on the card of a plugin whose package is listed in the pending-changes `failedInstalls` field, and keep its Uninstall action. The card reads a response without that field as having no failed installs.
