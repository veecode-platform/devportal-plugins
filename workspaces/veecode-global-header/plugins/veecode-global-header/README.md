# global-header

Welcome to the global-header plugin.

## Getting started

This plugin defines a global header for VeeCode DevPortal (an open-source Backstage distro).

Look for VeeCode DevPortal documentation to learn how to install and configure this plugin:

- [VeeCode DevPortal Customization](https://docs.platform.vee.codes/devportal/customization/)
- [VeeCode DevPortal Global Header Documentation](https://docs.platform.vee.codes/devportal/customization/custom-header)

## Requirements

This plugin requires other standard plugins to be installed in order to work properly:

- Notifications plugin: the `NotificationButton` component is used to display notifications in the global header.
- Signals plugin: in order to show notifications in real time, `NotificationButton` also requires the Signals plugin (it is optional, but required for real time notifications).

Both plugins are included by default in VeeCode DevPortal (statically linked).

If you disable the `NotificationButton` component in the global header configuration, then you don't need to install these plugins.

## Static configuration

To statically configure the global header using its defaults you need to add the following import to `Root.tsx`:

```tsx
import { 
  GlobalHeaderComponent, 
  defaultGlobalHeaderComponentsMountPoints 
} from '@veecode-platform/plugin-veecode-global-header';
```

And then you can add the `GlobalHeaderComponent` accondingly to your needs:

```tsx
      <div id="rhdh-above-sidebar-header-container">
        {/* update globalHeaderMountPoints config to test Global header */}
        <GlobalHeaderComponent
          globalHeaderMountPoints={defaultGlobalHeaderComponentsMountPoints}
        />
      </div>
```

## Dynamic configuration

To dynamically configure the global header using its defaults you need to add a dynamicPlugins snippet like this:

```yaml
dynamicPlugins:
  rootDirectory: dynamic-plugins-root
  frontend:
    veecode-platform.plugin-veecode-global-header:
      mountPoints:
        - mountPoint: application/header
          importName: GlobalHeader
          module: Legacy
          config:
            position: above-sidebar # above-main-content | above-sidebar
```

There are several extension points available to customize the global header. You can disable buttons, change icons and logos, and more. Look for more details in the [VeeCode DevPortal Global Header Documentation](https://docs.platform.vee.codes/devportal/customization/custom-header).

TODO: add example of one dynamic configuration with all custom mount points.

### Links in the application launcher and help menus

This list applies to the old frontend system only. On the new one, the Red Hat plugin draws both menus.

The application launcher has no links by default. The help menu has the support link, which appears when `app.support.url` is set. Add your own links to the `mountPoints` list of the plugin, next to the other entries:

```yaml
dynamicPlugins:
  frontend:
    veecode-platform.plugin-veecode-global-header:
      mountPoints:
        # ...the other mount points of the header
        - mountPoint: global.header/application-launcher
          importName: MenuItemLink
          module: Legacy
          config:
            section: Documentation
            priority: 150
            props:
              title: Engineering handbook
              type: extension
              link: https://docs.example.org/handbook
        - mountPoint: global.header/help
          importName: MenuItemLink
          module: Legacy
          config:
            priority: 100
            props:
              title: Quick start
              titleKey: help.quickStart
              type: extension
              link: https://docs.example.org/quick-start
```

## New frontend system (NFS)

The package root has a default export with a module for the `global-header` plugin of
`@red-hat-developer-hub/backstage-plugin-global-header`, which must be installed and draws the
header. The module replaces the item `gh-component:global-header/company-logo` (VeeCode logo when
`app.branding.fullLogo` is not set) and adds `gh-component:global-header/toggle-theme`. All other
items come from the Red Hat plugin, and menu links are configured there. The mount points above
only apply to the old frontend system.

Both items accept `priority` in `app.extensions`, and can be turned off:

```yaml
app:
  extensions:
    - gh-component:global-header/toggle-theme:
        config:
          priority: 75
```

The named export `veecodeGlobalHeaderTranslationsModule` carries the translations of the theme button.

## Sending notifications

You need to send notifications to the DevPortal backend in order to show them in the global header. The Backstage hosting app configured in this repository exposes the backend APIs directly with a plain text token for simplicity.

You can use the following `curl` command to send a notification:

```bash
NOTIFY_TOKEN="mysecrettoken"

curl -X POST http://localhost:7007/api/notifications/notifications \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer $NOTIFY_TOKEN" \
  -d '{
        "recipients": {
          "type": "broadcast"
        },
        "payload": {
          "title": "Title of broadcast message",
          "description": "The description of the message.",
          "link": "http://example.com/link",
          "severity": "high",
          "topic": "general"
        }
      }'
```

A helper script at the repository root, `scripts/send-notification.sh`, sends one. Run it from the repository root:

```bash
./scripts/send-notification.sh "Your custom message here"
```

## Source code

This plugin is part of the [VeeCode DevPortal Plugins Repository](https://github.com/veecode-platform/devportal-plugins).

