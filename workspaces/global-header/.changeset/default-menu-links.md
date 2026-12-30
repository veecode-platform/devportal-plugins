---
'@veecode-platform/plugin-veecode-global-header': minor
---

The application launcher and help menus have no links to external documentation by default. The entries "Developer Hub" and "RHDH Local" leave the launcher, and "Quick start" leaves the help menu, which keeps the support link of `app.support.url`. A launcher without links shows its empty state.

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
