# @veecode-platform/backstage-plugin-gitlab-pipelines-backend

## 1.2.0

### Minor Changes

- 314c777: Add the `gitlab.pipeline.read.all` permission. Its holder can read the pipelines, jobs, branches and teardown operations of any entity, without owning it. Write routes still require their own permission and ownership, and the grant is not evaluated when the permission framework is off. With the framework on, an allow-all policy also gives the grant; deny it explicitly if reads must stay with owners only. RBAC `superUsers` always hold it. The UI offers pipeline and job actions only to the entity's owner.

### Patch Changes

- A `spec.owner` without a namespace is now read as one of the entity's own namespace, as the catalog does. Before, the backend looked for it in `default`, so on an entity of another namespace a group of the same name in `default` passed as the owner, and the real owner was refused.
- Updated dependencies [314c777]
  - @veecode-platform/gitlab-pipelines-common@1.1.0
