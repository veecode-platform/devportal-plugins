---
'@veecode-platform/backstage-plugin-about-backend': minor
---

The operating system field, which includes the host name, and the resource utilization field of the About page check the permission `about.host.read` (action `read`, plugin ID `about`). The versions stay visible to every signed-in user.

If your portal has `permission.enabled: true`, grant `about.host.read` to the roles that use these two fields. For the other roles, the fields name the permission. When the permission service fails or does not answer in 2 seconds, the fields say that the permission could not be checked. With the RBAC plugin, also add `about` to `permission.rbac.pluginsWithPermission`, so that RBAC lists the permission. Without the permission framework, the page works as before.

For code that calls `createRouter` directly: it takes the `permissions` and `httpAuth` services, and reports the two fields only when it has both.
