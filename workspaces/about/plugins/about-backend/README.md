# @veecode-platform/backstage-plugin-about-backend

Backend plugin for the VeeCode DevPortal "About" page. Exposes a `/info` endpoint that returns system details (OS, memory, Node.js version, Backstage and DevPortal versions).

Supports dynamic plugin export via `rhdh-cli`.

## Access

`GET /api/about/info` answers every signed-in caller with the versions of the portal, Backstage and Node.js.

The fields about the server need a permission:

| Permission        | Action | Fields                                                                                                              |
| ----------------- | ------ | ------------------------------------------------------------------------------------------------------------------- |
| `about.host.read` | `read` | `operatingSystem` (host name and operating system) and `resourceUtilization` (memory and load of the whole machine) |

The check applies when `permission.enabled` is `true`. Without the permission, both fields say `Not reported: requires the permission about.host.read`. When the permission service fails or does not answer in 2 seconds, they say `Not reported: the permission about.host.read could not be checked`, and the log of the backend has the reason.

With the RBAC plugin, add the plugin ID `about` to `permission.rbac.pluginsWithPermission`, so that RBAC lists the permission:

```yaml
permission:
  enabled: true
  rbac:
    pluginsWithPermission:
      - about
```

Then grant it to a role. This example is for an RBAC CSV policy:

```csv
p, role:default/platform-admin, about.host.read, read, allow
```

A permission policy written in code can import `aboutHostReadPermission` from this package.
