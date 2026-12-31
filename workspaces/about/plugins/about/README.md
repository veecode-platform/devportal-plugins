# @veecode-platform/backstage-plugin-about

Frontend plugin for the VeeCode DevPortal "About" page. Displays system information such as OS, Node.js version, resource utilization, and Backstage/DevPortal versions.

Supports dynamic plugin export via `rhdh-cli`.

In a portal with `permission.enabled: true`, the OS and resource utilization fields need the permission `about.host.read`. See the [README of the backend plugin](../about-backend/README.md#access).

## Configuration

Every setting is optional and goes in `app-config.yaml`.

### Versions

The page shows the installed versions and does not look for a newer one: it makes no request to another site. The key `about.latestVersionUrl` of the 3.x line has no effect.

The installed version of the portal is the `version` field of `devportal.json`, in the root folder of the portal. Without that file, the tab shows `Not reported by this installation`.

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
