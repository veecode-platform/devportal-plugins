# @veecode-platform/backstage-plugin-about-backend

## 1.4.0

### Minor Changes

- The operating system field, which includes the host name, and the resource utilization field check the permission `about.host.read` on the 4.x line too. The versions stay visible to every signed-in user.

  If your portal has `permission.enabled: true`, grant `about.host.read` to the roles that use these two fields, and add `about` to `permission.rbac.pluginsWithPermission`. For the other roles, the fields name the permission.

## 1.3.0

### Minor Changes

- f6d8670: The operating system field, which includes the host name, and the resource utilization field of the About page check the permission `about.host.read` (action `read`, plugin ID `about`). The versions stay visible to every signed-in user.

  If your portal has `permission.enabled: true`, grant `about.host.read` to the roles that use these two fields. For the other roles, the fields name the permission. When the permission service fails or does not answer in 2 seconds, the fields say that the permission could not be checked. With the RBAC plugin, also add `about` to `permission.rbac.pluginsWithPermission`, so that RBAC lists the permission. Without the permission framework, the page works as before.

  For code that calls `createRouter` directly: it takes the `permissions` and `httpAuth` services, and reports the two fields only when it has both.

### Patch Changes

- 316bbe9: The Info tab looks for a newer version only when `about.latestVersionUrl` is set at the top level of `app-config.yaml`. The value is the address of a JSON document with a `version` field. The tab offers the update when that version is newer than the installed one.

  There is no default address. Without the setting, the page makes no request to another site, shows the installed version, and names the setting. The startup log of the backend names it too. A version that the portal does not know shows as "Not reported by this installation".

## 1.2.0

### Minor Changes

- 0cb6b86: Ship through the export overlay as OCI images instead of npm (plugins ADR-0010), built on the Backstage 1.52.0 host line. 1.1.0 was the last npm release; its source version had not been committed back, so this change starts from 1.1.0.
