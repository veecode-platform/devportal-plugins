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
  installation:
    enabled: true
    saveToSingleFile:
      file: /path/to/extensions-install.yaml
```

| Key                                             | Default | What it does                                                                                                                                   |
| ----------------------------------------------- | ------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| `extensions.installation.enabled`               | `true`  | `false` refuses every install, enable, disable and configuration change with HTTP 403. The catalog and the stored configuration stay readable. |
| `extensions.installation.saveToSingleFile.file` | not set | Path of the YAML file that receives the stored installations, for the program that installs the dynamic plugins when the portal starts.        |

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
