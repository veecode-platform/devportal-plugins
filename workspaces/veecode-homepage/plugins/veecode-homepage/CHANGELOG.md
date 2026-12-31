# @veecode-platform/plugin-veecode-homepage

## 2.0.0

### Major Changes

- The exports of the old frontend system move from the package root to `./legacy`. The root keeps the plugin of the new frontend system as the default export, and what both systems use.

  **Breaking.** An app on the old frontend system changes the import path:

  ```diff
  - import { VeecodeHomepagePage } from '@veecode-platform/plugin-veecode-homepage';
  + import { VeecodeHomepagePage } from '@veecode-platform/plugin-veecode-homepage/legacy';
  ```

  In a dynamic plugin configuration of the old system, add `module: Legacy` next to the `importName` of each export listed below.

  Moved: `VeecodeHomepagePage`, `VisitListener`, `veecodeHomepagePlugin`. A portal on the new frontend system needs no change.

## 1.3.0

### Minor Changes

- The home page of the 4.x line takes the links of the toolkit card from `veecodeHomepage.toolkit`. An empty list hides the card. Without the key, the card shows the same links as before.

  The "Resources" total counts only the catalog entities of kind `Resource`, so the number is lower on portals that have other kinds. The totals show a dash until the catalog answers.

### Patch Changes

- The label of the notifications button follows the language of the portal. It was in Portuguese in every language.

## 1.2.0

### Minor Changes

- 5feb0b1: Add the optional key `veecodeHomepage.toolkit` to `app-config.yaml`: the list of links of the toolkit card, each with a `label`, a `url` and an optional `icon`. An empty list hides the card. Without the key, the card shows the same links as before.

### Patch Changes

- c8e59a2: The README lists only the settings that the home page reads: the route, the visit recorder and the `headerColor1` and `headerColor2` colors. The `homepage.components`, `homepage.greeting` and `homepage.content` keys have no effect and can be removed from `app-config.yaml`.
- 957253f: The "Resources" total on the home page counts the catalog entities of kind `Resource`. The number is lower on portals that have components, systems, domains or templates, because the total included them.
- The totals of the home page show a dash until the catalog answers, and when it cannot be read. They showed 0.

## 1.0.7

### Patch Changes

- The home cards draw their buttons, lists and texts with the Material UI v4 the portal shares, not with a copy of their own. The copy added its style sheets after the portal's and turned the "Administration" menu entry black on the dark menu. `@backstage/plugin-home` and `@backstage/plugin-home-react` are patched to import from the shared name.

## 1.0.6

### Patch Changes

- Translations reach the dynamic portal: the app translations module is now the default export of a second exposed module, `./translations`, because the dynamic feature loader only reads default exports and the app translations input only accepts modules of the `app` plugin.

## 1.0.5

### Patch Changes

- Accept one `app.branding.fullLogo` for each theme (`light` and `dark`), besides a single text. The plugin declared the field as text only, and the portal refused to start when the logo had one version for each theme.

## 1.0.4

### Patch Changes

- 18a85b2: Keep the home page spacing when another dynamic plugin changes the MUI class prefix. The home content is now laid out with CSS grid and `gap` instead of nested `Grid spacing`. Grid spacing pads its items through a `.MuiGrid-item` selector built when MUI first loads; when a plugin later sets the `v5-` class prefix on the MUI copy the host shares, the items render as `v5-MuiGrid-item`, the padding never applies, and the cards slide under the header and off the left edge.

## 1.0.3

### Patch Changes

- 251b57e: Record visits on plain-HTTP origins. The plugin now installs a `crypto.randomUUID` fallback, which `@backstage/plugin-home` needs to save a visit and which browsers expose only in secure contexts.
