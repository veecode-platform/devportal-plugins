# devportal-marketplace-frontend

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
