# @veecode-platform/backstage-plugin-gitlab-pipelines

## 2.0.0

### Major Changes

- The exports of the old frontend system move from the package root to `./legacy`. The root keeps the plugin of the new frontend system as the default export, and what both systems use.

  **Breaking.** An app on the old frontend system changes the import path:

  ```diff
  - import { GitlabJobs } from '@veecode-platform/backstage-plugin-gitlab-pipelines';
  + import { GitlabJobs } from '@veecode-platform/backstage-plugin-gitlab-pipelines/legacy';
  ```

  In a dynamic plugin configuration of the old system, add `module: Legacy` next to the `importName` of each export listed below.

  Moved: `GitlabJobs`, `GitlabPipelineList`, `GitlabPipelinesList`, `gitlabPipelinesPlugin`, `plugin`. A portal on the new frontend system needs no change.

## 1.4.0

### Minor Changes

- The plugin runs on Backstage 1.54.9 with the changes of the 1.3 releases: the GitLab host comes from the entity, an action button appears only for an owner of the entity who holds the permission of that action, and `gitlab.pipeline.read.all` has effect only with `gitlabPipelines.readAll: true`.

  What to configure when you come from 1.1.x:

  - If the portal has a token for more than one GitLab, add `backstage.io/source-location` to the entities that the catalog reads from a file or from another service.
  - To let people read the pipelines of entities that they do not own, grant `gitlab.pipeline.read.all` and set `gitlabPipelines.readAll: true`.

### Patch Changes

- Updated dependencies
  - @veecode-platform/gitlab-pipelines-common@1.2.0

## 1.3.1

### Patch Changes

- The pipelines table and Cancel Pipeline follow the selected branch:

  - The table empties when the branch changes, and shows the pipelines of the new branch when GitLab answers. An answer about a branch that is no longer selected is ignored.
  - Cancel Pipeline cancels the latest pipeline of the selected branch. It does not appear while that pipeline is unknown.
  - After a branch change, a branch without pipelines shows "No pipelines found" and offers Run Pipeline. A branch that cannot be read shows the error. The branch selector stays in both cases.

## 1.3.0

### Minor Changes

- fa4765f: An action button appears only when the person owns the entity and holds the permission of that action:

  - Run Pipeline, and Run in the Jobs card: `gitlab.pipeline.trigger`.
  - Play and retry of a job: `gitlab.pipeline.play`.
  - Cancel of a pipeline or a job, and Stop in the Jobs card: `gitlab.pipeline.cancel`.

  The backend checks the same permissions, as before. If an owner misses a button after the upgrade, grant the permission to their role. With `permission.enabled` false every owner sees all the buttons.

- 9fbb808: The Jobs card (`GitlabJobs`) shows the status of the pipeline that each entry started. It reads the status from GitLab every 10 seconds, until the pipeline ends or waits for a manual job.

  - An entry that started no pipeline since the page was opened has a neutral icon.
  - Stop cancels the pipeline that the entry started, also when the project has a newer one.
  - An entry of `gitlab.com/jobs` without a variable, such as `Deploy` instead of `Deploy:DEPLOY`, has a disabled button that says what is missing.

  Run creates a pipeline with the variable set to `true`, as before. While that pipeline is in progress the entry offers Stop, and Run comes back when the pipeline ends or waits for a manual job. There is nothing to configure.

- 05b3188: The pipelines table and the Jobs card show the error that they had:

  - An error in another part of the page leaves the pipelines table as it is.
  - When GitLab or the backend refuses the pipelines or the branches, the card shows the reason, and does not keep loading or say that there is no data.
  - A project without pipelines shows "No pipelines found".

  The table and the card start again when the page moves from one entity to another, so they show only the errors, the pipelines and the entries of the entity on the screen. In earlier versions the entries of the previous entity stayed in the Jobs card.

## 1.2.0

### Minor Changes

- 314c777: Add the `gitlab.pipeline.read.all` permission. Its holder can read the pipelines, jobs, branches and teardown operations of any entity, without owning it. Write routes still require their own permission and ownership, and the grant is not evaluated when the permission framework is off. With the framework on, an allow-all policy also gives the grant; deny it explicitly if reads must stay with owners only. RBAC `superUsers` always hold it. The UI offers pipeline and job actions only to the entity's owner.

### Patch Changes

- Updated dependencies [314c777]
  - @veecode-platform/gitlab-pipelines-common@1.1.0
