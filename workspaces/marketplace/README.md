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
and the answer of the API has them in `warnings.missingEnvironmentVariables`.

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

The pending-changes button has its texts in English, German, Spanish, French, Italian, Japanese and Portuguese.
The portal loads them from the `translationResources` entry of the package:

```yaml
dynamicPlugins:
  frontend:
    devportal.pending-changes:
      translationResources:
        - importName: pendingChangesTranslations
          ref: pendingChangesTranslationRef
```

Without the entry, the button is in English.

The Marketplace pages are in English in a portal that loads them as a dynamic plugin.
