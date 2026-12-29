# @veecode-platform/plugin-veecode-homepage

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
