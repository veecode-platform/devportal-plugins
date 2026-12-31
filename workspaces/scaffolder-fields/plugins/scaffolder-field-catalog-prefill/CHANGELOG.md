# @veecode-platform/backstage-plugin-scaffolder-field-catalog-prefill

## 0.2.0

### Minor Changes

- The exports of the old frontend system move from the package root to `./legacy`. The root keeps the plugin of the new frontend system as the default export, and what both systems use.

  **Breaking.** An app on the old frontend system changes the import path:

  ```diff
  - import { CatalogEntityPrefillExtension } from '@veecode-platform/backstage-plugin-scaffolder-field-catalog-prefill';
  + import { CatalogEntityPrefillExtension } from '@veecode-platform/backstage-plugin-scaffolder-field-catalog-prefill/legacy';
  ```

  In a dynamic plugin configuration of the old system, add `module: Legacy` next to the `importName` of each export listed below.

  Moved: `CatalogEntityPrefillExtension`. A portal on the new frontend system needs no change.

## 0.1.0

### Minor Changes

- Add the `CatalogEntityPrefill` scaffolder field. Applied to the root object of a template step, it fills form properties from a catalog entity the user selects in the same step, so update and remove templates start from the current values and keep flat string parameters. It supports `when` and `readonlyWhen` conditions, reloads on every new selection, drops late responses, keeps the step from being submitted while the entity loads, and ships English and Brazilian Portuguese texts.
