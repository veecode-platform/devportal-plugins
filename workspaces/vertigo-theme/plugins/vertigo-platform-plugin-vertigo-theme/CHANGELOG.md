# vertigo-platform-plugin-vertigo-theme

## 0.2.1

### Patch Changes

- Make the tabs and the selected filters of the dark theme readable, and the title of the columns that cannot be sorted, such as "Actions", in both themes.
- Make the column titles of the dark theme, the select in the page header, the method badges of an API definition and the example of a missing annotation readable.

## 0.2.0

### Minor Changes

- The exports of the old frontend system move from the package root to `./legacy`. The root keeps the plugin of the new frontend system as the default export, and what both systems use.

  **Breaking.** An app on the old frontend system changes the import path:

  ```diff
  - import { VertigoDarkThemeProvider } from 'vertigo-platform-plugin-vertigo-theme';
  + import { VertigoDarkThemeProvider } from 'vertigo-platform-plugin-vertigo-theme/legacy';
  ```

  In a dynamic plugin configuration of the old system, add `module: Legacy` next to the `importName` of each export listed below.

  Moved: `VertigoDarkThemeProvider`, `VertigoHeaderBadge`, `VertigoLightThemeProvider`, `vertigoThemePlugin`. A portal on the new frontend system needs no change.

## 0.1.4

### Patch Changes

- The empty screens (APIs, Docs, Self-Service and others) no longer show the illustration in Red Hat's colors: the text and the buttons are centered in its place.

## 0.1.3

### Patch Changes

- The catalog and API tables fit the page at 1440 px, with the favorite star visible: narrower side padding in dense tables, no reserved space for the hidden sort arrow, and long links in descriptions break.

## 0.1.2

### Patch Changes

- Pages longer than the window scroll again on the 4.x shell: `BackstageSidebarPage` is the scroll container, as in the Red Hat theme (the image pins `html` and `#root` to the window height). Table names no longer break in the middle of a word, and contained buttons keep their look when a late MUI v4 reset is injected (APIs page, "Register Existing API").

## 0.1.1

### Patch Changes

- Hide the menu scrollbar so the sidebar stops widening when the menu overflows (Chrome 121+).
