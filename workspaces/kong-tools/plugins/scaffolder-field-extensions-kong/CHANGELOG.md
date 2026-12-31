# @veecode-platform/backstage-plugin-scaffolder-field-extensions-kong

## 2.0.0

### Major Changes

- The exports of the old frontend system move from the package root to `./legacy`. The root keeps the plugin of the new frontend system as the default export, and what both systems use.

  **Breaking.** An app on the old frontend system changes the import path:

  ```diff
  - import { KongServiceManagerContent } from '@veecode-platform/backstage-plugin-kong-service-manager';
  + import { KongServiceManagerContent } from '@veecode-platform/backstage-plugin-kong-service-manager/legacy';
  ```

  In a dynamic plugin configuration of the old system, add `module: Legacy` next to the `importName` of each export listed below.

  Moved: `KongInstancePickerExtension`, `KongServiceManagerContent`, `kongServiceManagerPlugin`. A portal on the new frontend system needs no change.
