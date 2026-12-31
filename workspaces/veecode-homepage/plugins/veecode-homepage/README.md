# VeeCode Homepage Plugin

A homepage plugin for Backstage with a greeting, catalog totals, visited and starred pages, and quick links. It is the first page that users see in your developer portal.

## What it does

The VeeCode Homepage plugin creates a modern, responsive homepage that includes:

- **Home Greeting**: Welcome section with the name and avatar of the signed-in user
- **Home Content**: Catalog totals, recently and top visited pages, starred entities, and a toolkit card with links
- **Visit Tracking**: Built-in API for tracking user visits and popular content

The plugin integrates seamlessly with Backstage's core components and theming system, providing a cohesive user experience.

## Installation

### Standard Installation

To install the plugin in your Backstage app:

```bash
# Install the plugin
yarn add @veecode-platform/plugin-veecode-homepage
```

Then add it to your app by importing it in your `App.tsx`:

```tsx
import { VeecodeHomepagePage } from '@veecode-platform/plugin-veecode-homepage/legacy';

// In your routes
<Route path="/" element={<VeecodeHomepagePage />} />;
```

### Dynamic Plugin Installation

For VeeCode DevPortal, Red Hat Developer Hub and other portals that load dynamic plugins, the plugin is published as an OCI image. Add it to `dynamic-plugins.yaml`:

```yaml
plugins:
  - package: oci://quay.io/veecode/veecode-platform-plugin-veecode-homepage:<tag>
    disabled: false
```

## Configuration

### Route and visit recorder

In a portal that loads dynamic plugins, add the following to your `app-config.yaml`:

```yaml
dynamicPlugins:
  frontend:
    veecode-platform.plugin-veecode-homepage:
      dynamicRoutes:
        - path: /
          importName: VeecodeHomepagePage
          module: Legacy
      mountPoints:
        - mountPoint: application/listener
          importName: VisitListener
          module: Legacy
```

`VisitListener` records the visits that the "Recently Visited" and "Top Visited" cards show.

### Colors

The greeting background goes from `headerColor1` to `headerColor2`. The catalog totals and the "Top Visited" chart use shades of `headerColor1`. Both keys are optional:

```yaml
app:
  branding:
    theme:
      light:
        headerColor1: '#45556D'
        headerColor2: '#86F4CE'
      dark:
        headerColor1: '#45556D'
        headerColor2: '#86F4CE'
```

### Toolkit links

`veecodeHomepage.toolkit` sets the links of the toolkit card, in the order they are shown:

```yaml
veecodeHomepage:
  toolkit:
    - label: Handbook
      url: /docs/default/component/handbook
      icon: docs
    - label: Service desk
      url: https://support.example.com
      icon: support
```

| Key     | Required | Value                                                                  |
| ------- | -------- | ---------------------------------------------------------------------- |
| `label` | yes      | Text of the link. It is shown as written in every language.            |
| `url`   | yes      | An absolute address, or a path inside the portal.                      |
| `icon`  | no       | `docs`, `community`, `website` or `support`. The default is `website`. |

Without this key, the card shows the VeeCode links for documentation, community, website and support. An empty list (`toolkit: []`) hides the card.

## Development

### Local Development

Run the development app from the workspace root, `workspaces/veecode-homepage`. It opens the homepage at `/`:

```bash
yarn start
```

### Testing

Run the test suite:

```bash
yarn test
```

### Building

Build the plugin:

```bash
yarn build
```

For dynamic plugin builds:

```bash
yarn build-dynamic-plugin
```

## API Integration

The plugin includes a visits tracking API that integrates with Backstage's storage and identity APIs to track user interactions and popular content.

## License

Apache-2.0
