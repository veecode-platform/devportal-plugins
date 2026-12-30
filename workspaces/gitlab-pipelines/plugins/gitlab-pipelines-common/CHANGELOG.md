# @veecode-platform/gitlab-pipelines-common

## 1.2.0

### Minor Changes

- The plugin runs on Backstage 1.54.9 with the changes of the 1.3 releases: the GitLab host comes from the entity, an action button appears only for an owner of the entity who holds the permission of that action, and `gitlab.pipeline.read.all` has effect only with `gitlabPipelines.readAll: true`.

  What to configure when you come from 1.1.x:

  - If the portal has a token for more than one GitLab, add `backstage.io/source-location` to the entities that the catalog reads from a file or from another service.
  - To let people read the pipelines of entities that they do not own, grant `gitlab.pipeline.read.all` and set `gitlabPipelines.readAll: true`.

## 1.1.0

### Minor Changes

- 314c777: Add the `gitlab.pipeline.read.all` permission. Its holder can read the pipelines, jobs, branches and teardown operations of any entity, without owning it. Write routes still require their own permission and ownership, and the grant is not evaluated when the permission framework is off. With the framework on, an allow-all policy also gives the grant; deny it explicitly if reads must stay with owners only. RBAC `superUsers` always hold it. The UI offers pipeline and job actions only to the entity's owner.
