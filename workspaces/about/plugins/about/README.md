# @veecode-platform/backstage-plugin-about

Frontend plugin for the VeeCode DevPortal "About" page. Displays system information such as OS, Node.js version, resource utilization, and Backstage/DevPortal versions.

Supports dynamic plugin export via `rhdh-cli`.

In a portal with `permission.enabled: true`, the OS and resource utilization fields need the permission `about.host.read`. See the [README of the backend plugin](../about-backend/README.md#access).

## Configuration

Every setting is optional and goes in `app-config.yaml`.

### Version check

`about.latestVersionUrl` is the address of a JSON document whose `version` field has the latest version of the portal. The Info tab offers the update when that version is newer than the installed one. Both have to be [semantic versions](https://semver.org), such as `3.1.0`; with any other value, the tab shows only the installed version.

```yaml
about:
  latestVersionUrl: https://versions.example.com/portal.json
```

```json
{ "version": "3.2.0" }
```

The installed version is the `version` field of `devportal.json`, in the root folder of the portal. Without that file, the tab shows `Not reported by this installation` and offers no update.

The browser reads the address each time somebody opens the tab. The server has to allow requests from the address of the portal (CORS), and `backend.csp.connect-src` has to allow the server.

Without the setting, the page makes no request. The Info tab and the startup log of the backend name the setting. When the address does not return a version, the Info tab says so and shows the installed version.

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
