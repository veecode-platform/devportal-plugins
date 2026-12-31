# @veecode-platform/plugin-veecode-global-header

## 2.0.0

### Major Changes

- The exports of the old frontend system move from the package root to `./legacy`. The root keeps the plugin of the new frontend system as the default export, and what both systems use.

  **Breaking.** An app on the old frontend system changes the import path:

  ```diff
  - import { ApplicationLauncherDropdown } from '@veecode-platform/plugin-veecode-global-header';
  + import { ApplicationLauncherDropdown } from '@veecode-platform/plugin-veecode-global-header/legacy';
  ```

  In a dynamic plugin configuration of the old system, add `module: Legacy` next to the `importName` of each export listed below.

  Moved: `ApplicationLauncherDropdown`, `CompanyLogo`, `CreateDropdown`, `Divider`, `GlobalHeader`, `GlobalHeaderComponent`, `HeaderButton`, `HeaderIcon`, `HeaderIconButton`, `HelpDropdown`, `LogoutButton`, `MenuItemLink`, `NotificationBanner`, `NotificationButton`, `ProfileDropdown`, `RegisterAComponentSection`, `SearchComponent`, `SoftwareTemplatesSection`, `Spacer`, `StarredDropdown`, `SupportButton`, `ToggleThemeButton`, `defaultGlobalHeaderComponentsMountPoints`, `globalHeaderPlugin`. A portal on the new frontend system needs no change.

## 1.3.0

### Minor Changes

- On the 4.x line, the application launcher and the help menu that this package exports for the old frontend system have no external links by default, and the create menu links each template to its form in the namespace of the template.

  On the new frontend system, the Red Hat plugin `@red-hat-developer-hub/backstage-plugin-global-header` draws these menus, and nothing changes. The logo and the theme button stay.

## 1.2.0

### Minor Changes

- 90744ad: The application launcher and help menus have no links to external documentation by default. The entries "Developer Hub" and "RHDH Local" leave the launcher, and "Quick start" leaves the help menu, which keeps the support link of `app.support.url`. A launcher without links shows its empty state.

  To show links, add entries to `dynamicPlugins.frontend.veecode-platform.plugin-veecode-global-header.mountPoints`, with the mount point `global.header/application-launcher` or `global.header/help`:

  ```yaml
  - mountPoint: global.header/application-launcher
    importName: MenuItemLink
    config:
      section: Documentation
      priority: 150
      props:
        title: Engineering handbook
        type: extension
        link: https://docs.example.org/handbook
  ```

  A portal that lists its own mount points for these menus keeps the links it lists.

### Patch Changes

- 30ff8c5: The create menu links each template to its form in the namespace of the template. A template without a namespace uses `default`.

## 1.0.4

### Patch Changes

- Translations reach the dynamic portal: the app translations module is now the default export of a second exposed module, `./translations`.
