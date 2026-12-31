# @veecode-platform/backstage-plugin-scaffolder-field-extensions-kong

Scaffolder field extensions for [Kong](https://konghq.com/) integration in [Backstage](https://backstage.io/).

Provides a **KongInstancePicker** custom field that lets users select a Kong instance from the available instances configured in the backend.

## Features

- Autocomplete dropdown listing all Kong instances from `kong-service-manager-backend`
- Displays instance ID, description, API base URL, and workspace
- Returns the selected instance ID as a `string` value

## Installation

This plugin is not published as an OCI artifact yet: the `kong-tools` workspace in
`devportal-plugin-export-overlays` publishes the Kong Service Manager frontend and backend
only. Until it is, register it in a static app (below), or load its local export with
`yarn dev:dynamic` from the `kong-tools` workspace.

### Prerequisites

This plugin requires the [`kong-service-manager-backend`](../kong-service-manager-backend/README.md)
plugin to be configured, as it fetches instances from its `/instances` endpoint.

## Usage

### Static Backstage app

Register the field extension in your `App.tsx`:

```tsx
import { KongInstancePickerExtension } from '@veecode-platform/backstage-plugin-scaffolder-field-extensions-kong/legacy';
import { ScaffolderPage } from '@backstage/plugin-scaffolder';

// Inside your App routes:
<Route path="/create" element={<ScaffolderPage />}>
  <KongInstancePickerExtension />
</Route>
```

### Dynamic plugin (VeeCode / RHDH )

Add to your `dynamic-plugins.yaml`:

```yaml
plugins:
  - package: ./dynamic-plugins/dist/veecode-platform-backstage-plugin-scaffolder-field-extensions-kong-dynamic
    disabled: false
    pluginConfig:
      dynamicPlugins:
        frontend:
          veecode-platform.backstage-plugin-scaffolder-field-extensions-kong:
            scaffolderFieldExtensions:
              - importName: KongInstancePickerExtension
                module: Legacy
```

## Using in a template

Reference `KongInstancePicker` as a `ui:field` in your scaffolder template:

```yaml
apiVersion: scaffolder.backstage.io/v1beta3
kind: Template
metadata:
  name: example-with-kong
spec:
  parameters:
    - title: Kong Configuration
      properties:
        kongInstance:
          title: Kong Instance
          type: string
          description: Select the target Kong instance
          ui:field: KongInstancePicker
  steps:
    - id: log
      name: Log selected instance
      action: debug:log
      input:
        message: "Selected Kong instance: ${{ parameters.kongInstance }}"
```

## Exports

| Export                       | Description                              |
| ---------------------------- | ---------------------------------------- |
| `KongInstancePickerExtension` | Scaffolder field extension component     |
| `KongInstancePickerSchema`    | JSON Schema for the field's return value |

## New frontend system (NFS)

The package root has a default export with the plugin `scaffolder-field-extensions-kong`. It
registers the field `KongInstancePicker` in the scaffolder; templates do not change and no
`app-config` is needed.

## License

Apache-2.0
