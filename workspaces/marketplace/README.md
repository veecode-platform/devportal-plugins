# Marketplace

The Marketplace lists the plugins of the portal's software catalog and installs, enables, disables
and configures them from the screen. The workspace publishes three packages:

| Package                                  | What it is                                                     |
| ---------------------------------------- | -------------------------------------------------------------- |
| `devportal-marketplace-frontend-dynamic` | The Marketplace pages                                          |
| `devportal-marketplace-backend`          | The API of the pages, under `/api/extensions`                  |
| `devportal-pending-changes-dynamic`      | The header button that lists the changes waiting for a restart |

[`dynamic-plugins.yaml`](dynamic-plugins.yaml) has the plugin configuration of each package.

## Configuration

Every key is optional and goes in `app-config.yaml`.

```yaml
extensions:
  documentationUrl: https://docs.example.com/portal/plugins
  installation:
    enabled: true
    saveToSingleFile:
      file: /path/to/extensions-install.yaml
```

| Key                                             | Default                         | What it does                                                                                                                                   |
| ----------------------------------------------- | ------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| `extensions.documentationUrl`                   | VeeCode DevPortal documentation | Address of the "View all plugins" and "View documentation" buttons, which appear when the Marketplace has no plugins to list.                  |
| `extensions.installation.enabled`               | `true`                          | `false` refuses every install, enable, disable and configuration change with HTTP 403. The catalog and the stored configuration stay readable. |
| `extensions.installation.saveToSingleFile.file` | not set                         | Path of the YAML file that receives the stored installations, for the program that installs the dynamic plugins when the portal starts.        |

When the database has no installations yet, the backend reads them from this file, and a missing or
empty file means that there are none. When it cannot read the whole file, it leaves the file
untouched and starts with installation turned off. This happens with a YAML syntax error, without a
`plugins` list, with an invalid entry or with a package listed twice. The backend log names the file
and the problem. Correct the file and restart the portal.

## Warnings of a change

An install stores the first configuration example of each package that has no configuration yet. The
example can read environment variables, such as `${SONARQUBE_URL}`. The change is stored even when
the portal process does not have a variable. The screen and the backend log name the missing ones,
never their values, and the answer of the API has them in `warnings.missingEnvironmentVariables`.

Set the variables before you restart the portal, or disable the plugin. Set passwords, tokens and
client secrets as variables too: the text of the editor is stored in the database as plain text.

A plugin that requires the value stops the start of the portal. The new process answers 503 on
`/.backstage/health/v1/readiness`, and its log names the plugin and the configuration key, not the
variable. In Kubernetes the previous pod keeps serving during a rolling update, but a portal without
a previous pod stays down. To recover, do one of these and restart the portal:

- Set the variables in the environment of the portal.
- Disable the packages in the portal configuration (`disabled: true` in `dynamicPlugins.plugins` of
  the Helm chart). This works with the portal down, and it wins over what the database has.
- While the previous pod is still up, open the editor of the plugin, set `disabled: true` in each
  package and save. The card of a plugin with a pending install has no button to cancel it.

When the backend cannot read the stored configuration for this check, the change still counts as
done, and the backend log says that the check did not run.

The check reads the variables of the running process. A variable that is added to the portal counts
after the restart.

Without `extensions.installation.saveToSingleFile.file`, a change is stored only in the database. The
backend logs this when it starts. Each change shows it on the screen, and the answer of the API has
the key in `warnings.missingConfigurationKey`.

## Permissions

The backend checks these permissions when the portal has the permission framework turned on. Without
the framework, every signed-in user can do everything.

| Permission                              | Action   | What it allows                                                                                                                                                                |
| --------------------------------------- | -------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `extensions.plugin.configuration.read`  | `read`   | Read the stored configuration of a plugin, the list of loaded plugins (`GET /api/extensions/loaded-plugins`) and the pending changes (`GET /api/extensions/pending-changes`). |
| `extensions.plugin.configuration.write` | `create` | Install, enable, disable and configure a plugin.                                                                                                                              |

Both accept the conditions `HAS_NAME` and `HAS_ANNOTATION`. A conditional read shows only the
packages of the plugins that match.

Without the read permission, the catalog stays open, the "Installed packages" tab shows the refusal,
a plugin card shows only the status that the software catalog has, and the pending-changes button
stays hidden.

## Languages

The pending-changes button has its texts in English, German, Spanish, French, Italian, Japanese and
Portuguese. The Marketplace pages have them in the same languages, except Portuguese, which covers
the warnings of a change; the other texts of the pages stay in English.

In a portal with the new frontend system, both packages register their translations when they load,
and there is nothing to configure. The portal shows the languages of `app` → `extensions` →
`api:app/app-language`.
