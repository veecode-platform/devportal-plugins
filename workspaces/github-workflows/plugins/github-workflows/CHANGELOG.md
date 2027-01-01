# @veecode-platform/backstage-plugin-github-workflows

## 2.0.1

### Patch Changes

- Use the colors of the portal theme on the page of a run, and open the last run in the plugin from the name of the workflow. The link to GitHub is on the page of the run.

## 2.0.0

### Major Changes

- The exports of the old frontend system move from the package root to `./legacy`. The root keeps the plugin of the new frontend system as the default export, and what both systems use.

  **Breaking.** An app on the old frontend system changes the import path:

  ```diff
  - import { EntityGithubWorkflowsCard } from '@veecode-platform/backstage-plugin-github-workflows';
  + import { EntityGithubWorkflowsCard } from '@veecode-platform/backstage-plugin-github-workflows/legacy';
  ```

  In a dynamic plugin configuration of the old system, add `module: Legacy` next to the `importName` of each export listed below.

  Moved: `EntityGithubWorkflowsCard`, `EntityGithubWorkflowsContent`, `GithubWorkflowsContent`, `GithubWorkflowsOverviewContent`, `GithubWorkflowsTabContent`, `githubWorkflowsPlugin`, `plugin`. A portal on the new frontend system needs no change.

## 1.6.0

### Minor Changes

- The plugin runs on Backstage 1.54.9 with the checks of version 1.5.0: the backend accepts a repository only when the caller can see a catalog entity that points to it, and each operation has its own permission.

  What to configure when you come from 1.3.x or 1.4.0:

  - With `permission.enabled: true`, grant `github.workflow.read` (action `read`), `github.workflow.run` (action `create`), `github.workflow.cancel` (action `delete`) and `github.workflow.logs.read` (action `read`) to the roles that use the plugin.
  - With the RBAC plugin, add `github-workflow-backend` to `permission.rbac.pluginsWithPermission`.
  - A script that calls the API needs a catalog entity with the `github.com/project-slug` annotation for each repository that it uses.

  Install the frontend and the backend of this version together.

### Patch Changes

- Updated dependencies
  - @veecode-platform/github-workflows-common@1.6.0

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

- 77b590e: The page of a run and the parameters dialog open on portals that pass no theme to `@mui/styles`.
- c93a642: Removed an error panel that no page used. Nothing changes on the screen.
- fe0c8f8: A workflow started from the parameters dialog receives the values typed there. It received none, so GitHub used the defaults of the workflow. A checkbox whose default is `true` starts checked in that dialog. It started unchecked, and the run still used `true`.
- 07955a5: A workflow that never ran shows the run icon, and no longer an error. A run that ended as neutral, stale, skipped, or action required has its own label, and "Timed out" stays only for a run that timed out. A run that GitHub could not start (`startup_failure`) shows an error.

  The `/workflows` endpoint now answers the conclusion `default`, and no longer `failure`, for a workflow that never ran.

- Updated dependencies [af38546]
- Updated dependencies [c1edecc]
  - @veecode-platform/github-workflows-common@1.5.0
