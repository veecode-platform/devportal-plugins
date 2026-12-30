# @veecode-platform/plugin-veecode-homepage

## 1.2.0

### Minor Changes

- 5feb0b1: Add the optional key `veecodeHomepage.toolkit` to `app-config.yaml`: the list of links of the toolkit card, each with a `label`, a `url` and an optional `icon`. An empty list hides the card. Without the key, the card shows the same links as before.

### Patch Changes

- c8e59a2: The README lists only the settings that the home page reads: the route, the visit recorder and the `headerColor1` and `headerColor2` colors. The `homepage.components`, `homepage.greeting` and `homepage.content` keys have no effect and can be removed from `app-config.yaml`.
- 957253f: The "Resources" total on the home page counts the catalog entities of kind `Resource`. The number is lower on portals that have components, systems, domains or templates, because the total included them.
- The totals of the home page show a dash until the catalog answers, and when it cannot be read. They showed 0.

## 1.0.4

### Patch Changes

- 18a85b2: Keep the home page spacing when another dynamic plugin changes the MUI class prefix. The home content is now laid out with CSS grid and `gap` instead of nested `Grid spacing`. Grid spacing pads its items through a `.MuiGrid-item` selector built when MUI first loads; when a plugin later sets the `v5-` class prefix on the MUI copy the host shares, the items render as `v5-MuiGrid-item`, the padding never applies, and the cards slide under the header and off the left edge.

## 1.0.3

### Patch Changes

- 251b57e: Record visits on plain-HTTP origins. The plugin now installs a `crypto.randomUUID` fallback, which `@backstage/plugin-home` needs to save a visit and which browsers expose only in secure contexts.
