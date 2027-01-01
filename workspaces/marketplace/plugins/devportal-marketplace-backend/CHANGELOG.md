# devportal-marketplace-backend

## 0.7.0

### Minor Changes

- Warn when a stored change sets a configuration key to another value than an enabled package does, because the portal does not start with both.

## 0.6.0

### Minor Changes

- Warn when the backend package of a front-end plugin is not enabled, name the packages of a plugin that the installation left out, and keep an example from repeating a configuration key that is already set to another value.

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

## 0.4.1

### Patch Changes

- The backend leaves the file of `extensions.installation.saveToSingleFile.file` untouched when it cannot read all of it into an empty database: YAML with a syntax error, a file without a `plugins` list, an entry that is not a map or has an invalid field, or a package listed twice. The portal starts with plugin installation turned off, and the backend log and the answer of the installation routes name the file and the problem. Correct the file and restart the portal to turn installation on. A missing or empty file is a normal first start, and YAML aliases in the file are stored with their values.
- Enabling a package keeps every field stored for it, such as `integrity`. Only `package` and `disabled` change, and the first `appConfigExamples` entry is still added when there is no `pluginConfig`.

- Refuse a package saved from its own page when its default configuration reads environment variables the portal pod does not have. `POST /package/:namespace/:name/configuration` checked only the text it received, and the package page sends none of the configuration for a package that is not installed yet, so the package was stored and kept the portal from starting at the next restart. An entry without `pluginConfig` now keeps the one already stored for the plugin or gets the package's first `appConfigExamples` entry before the check, as `POST /plugin/:namespace/:name/configuration` does. The route also answers 400 with the line and column to YAML with a syntax error, which used to skip the check. (#120)

## 0.4.0

### Minor Changes

- 43aaeaf: `GET /api/extensions/loaded-plugins` and `GET /api/extensions/pending-changes` check the permission `extensions.plugin.configuration.read`, which the Marketplace already uses for the stored configuration. A conditional decision returns only the packages of the plugins that match it.

  In a portal with the permission framework turned on, a user without this permission no longer sees the loaded plugins, the pending and failed states on the plugin cards, or the pending-changes button in the header. The catalog stays open. To bring them back, give `extensions.plugin.configuration.read` (action `read`) to the role. A portal without the permission framework works as before.

  After a refusal, the button does not ask the backend again until the page is loaded again.

  The "Installed packages" tab shows no count when it cannot read the list, and the table shows the reason.

- 8027d99: `extensions.installation.enabled: false` now turns off plugin installation. The backend answers 403 and names the key when someone installs, enables, disables or configures a plugin or a package. The catalog and the stored configuration stay readable. A portal that does not set the key, or sets it to `true`, works as before.
- 686b6ad: A portal without `extensions.installation.saveToSingleFile.file` now says so. The change is still stored in the database. The backend logs a warning when it starts, each change shows on the screen that no installation file is written, and the answer of the four write routes has the key in `warnings.missingConfigurationKey`. A portal that sets the key sees no difference.
- 85fba22: Installing, enabling or configuring a plugin now warns when its configuration reads an environment variable that the portal process does not have. The change is stored as before. The screen and the backend log name the variables, and the answer of the four write routes has them in `warnings.missingEnvironmentVariables`. `${NAME:-fallback}` with a fallback and the escaped `$${NAME}` give no warning. When the stored configuration cannot be read for this check, the change still counts as done, and the backend log says so.

- Refuse a plugin or package configuration that reads environment variables the portal pod does not have. Saving it (`POST /plugin/:namespace/:name/configuration`, `POST /package/:namespace/:name/configuration`) and installing it from the card or the enable toggle (`PATCH .../configuration/disable` with `disabled: false`, which stores the package's first `appConfigExamples` entry) look for every `${NAME}` in the values of the enabled entries; when any variable is missing from the process the route answers 400 `InputError` with the names only, never values, and stores nothing. Before, such a configuration was stored and kept the portal from starting at the next restart. `${NAME:-fallback}` passes when the fallback is not empty and `$${NAME}` is a literal, as in `@backstage/config-loader`; values typed in the editor without `${...}` pass.

  The alert that blocks Install on the install page, the package edit page and the plugin card now names the missing variables, says that a variable added to the pod is only read after the restart, that passwords, tokens and client secrets go in pod variables and never in the editor (its content is stored in plain text), and links the plugin source code. English plus the de, es, fr, it and ja translations.

## 0.3.1

### Patch Changes

- 478d087: Reject YAML with a syntax error when a plugin is installed or its configuration is saved. The install page no longer sends it and shows the line and column of the first error; `POST /plugin/:namespace/:name/configuration` answers 400 with the same position. Before, the page re-serialized whatever the parser recovered, so a mis-indented key, an unclosed quote or a tab could be stored as a different configuration than the one typed.
- 4f49922: Store the YAML typed on a plugin's install and edit page. `POST /plugin/:namespace/:name/configuration` ignored it and stored the `pluginConfig` already saved or the package's first `appConfigExamples` entry. The example is now added only to a package entry that comes without `pluginConfig`.

## 0.3.0

### Minor Changes

- 9ec789d: Keep one row per plugin in `marketplace_installations`. Installing or uninstalling a newer reference of a plugin that is already stored (the catalog now offers a newer tag or digest) replaces the stored row instead of adding a second one, which made the next boot fail with `Duplicate OCI plugin configuration`. One case is left alone: a reference without a `!selector` that matches stored rows with two or more different selectors of the same OCI image replaces nothing and is stored as its own row (devportal-core leaves such a row out of the generated install file and logs a warning). The new row inherits the replaced row's `pluginConfig` when it brings none, and the package lookups find the row of an older reference of the same plugin. The migration `one_row_per_plugin` deletes the duplicates a portal already holds: it keeps the enabled row, then the most recently updated one, then the one with the later `package_name`. A group that such a selector-less row links is left untouched. Its `down` does nothing, because deleted rows cannot be restored. The file storage fallback follows the same rule. On PostgreSQL, each write locks `marketplace_installations` in `SHARE ROW EXCLUSIVE` mode before it reads, so two concurrent installs of one plugin cannot both add a row.

## 0.2.0

### Minor Changes

- 6134b03: Add the nullable `requested_ref` and `resolved_digest` columns to `marketplace_installations`. The portal's install pre-step reads them when they exist and stores each resolved OCI digest in `resolved_digest`, so a restart installs the same image instead of resolving the tag again. `GET /api/extensions/pending-changes` also returns `failedInstalls`: the enabled packages that did not load at this boot and were not changed since it. A package counts as loaded when a loaded plugin matches the `spec.packageName` of its catalog entity, the rule the catalog uses for `installStatus`, so a package the catalog does not know is never listed. `pendingInstalls` and `pendingRemovals` use the same rule, so a package without a `!selector` that is disabled while loaded now reaches `pendingRemovals`. `count` still counts only pending installs and removals.
