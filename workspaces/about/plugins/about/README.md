# @veecode-platform/backstage-plugin-about

Frontend plugin for the VeeCode DevPortal "About" page. Displays system information such as OS, Node.js version, resource utilization, and Backstage/DevPortal versions.

Supports dynamic plugin export via `rhdh-cli`.

## Configuration

Every setting is optional and goes in `app-config.yaml`.

### Support tab

`about.support.items` lists the contacts of the Support tab, in order. Without it, the tab shows the contacts of VeeCode. An empty list (`items: []`) removes the tab.

```yaml
about:
  support:
    items:
      - title: Platform team
        description: Requests about the portal
        url: mailto:platform@example.com
        icon: email
      - title: Handbook
        url: https://handbook.example.com
        icon: docs
```

| Key           | Required | Value                                                                                                                 |
| ------------- | -------- | --------------------------------------------------------------------------------------------------------------------- |
| `title`       | yes      | Name of the contact                                                                                                   |
| `url`         | yes      | Address that the item opens, in a new tab                                                                             |
| `description` | no       | Text under the name                                                                                                   |
| `icon`        | no       | Name of an icon that the portal registers, such as `email`, `chat`, `docs` or `help`. Without it, the icon is `help`. |
