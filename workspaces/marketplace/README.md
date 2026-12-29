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
