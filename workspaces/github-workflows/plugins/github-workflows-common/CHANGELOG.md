# @veecode-platform/github-workflows-common

## 1.6.0

### Minor Changes

- The plugin runs on Backstage 1.54.9 with the checks of version 1.5.0: the backend accepts a repository only when the caller can see a catalog entity that points to it, and each operation has its own permission.

  What to configure when you come from 1.3.x or 1.4.0:

  - With `permission.enabled: true`, grant `github.workflow.read` (action `read`), `github.workflow.run` (action `create`), `github.workflow.cancel` (action `delete`) and `github.workflow.logs.read` (action `read`) to the roles that use the plugin.
  - With the RBAC plugin, add `github-workflow-backend` to `permission.rbac.pluginsWithPermission`.
  - A script that calls the API needs a catalog entity with the `github.com/project-slug` annotation for each repository that it uses.

  Install the frontend and the backend of this version together.

## 1.5.0

### Minor Changes

- af38546: The backend checks every request before it calls GitHub:

  - **Repository:** it accepts a repository only when the caller can see a catalog entity that points to it, on the same GitHub host. A script that calls the API needs an entity with the `github.com/project-slug` annotation for each repository it uses; without one it gets `403`. A service token with `accessRestrictions` also needs an entry `plugin: catalog`, without `permission` or `permissionAttribute`, because the backend looks up the entity on behalf of the caller.
  - **Permission:** each operation has its own permission. If your portal has `permission.enabled: true`, grant these to the roles that use the plugin:
    - `github.workflow.read` (action `read`): see workflows, branches, environments, runs, and jobs.
    - `github.workflow.run` (action `create`): start a workflow.
    - `github.workflow.cancel` (action `delete`): cancel a run.
    - `github.workflow.logs.read` (action `read`): download the log of a job.

  With the RBAC plugin, also add `github-workflow-backend` to `permission.rbac.pluginsWithPermission`. Without the permission framework, the page works as before.

  When the backend refuses an action, the page shows the reason and keeps the state of the run. Install the frontend and the backend of this version together to see the reason.

### Patch Changes

- c1edecc: Links follow your portal and your GitHub:

  - The commit link opens the repository on its own GitHub host, GitHub Enterprise included.
  - The logs button of the table and the workflow name in the card open the run in the plugin's tab, at any path, and keep the base path of the portal. When no tab shows the plugin, the card uses `/ci-cd`, as before.
