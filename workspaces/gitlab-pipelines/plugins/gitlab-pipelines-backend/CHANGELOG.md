# @veecode-platform/backstage-plugin-gitlab-pipelines-backend

## 1.4.0

### Minor Changes

- The plugin runs on Backstage 1.54.9 with the changes of the 1.3 releases: the GitLab host comes from the entity, an action button appears only for an owner of the entity who holds the permission of that action, and `gitlab.pipeline.read.all` has effect only with `gitlabPipelines.readAll: true`.

  What to configure when you come from 1.1.x:

  - If the portal has a token for more than one GitLab, add `backstage.io/source-location` to the entities that the catalog reads from a file or from another service.
  - To let people read the pipelines of entities that they do not own, grant `gitlab.pipeline.read.all` and set `gitlabPipelines.readAll: true`.

### Patch Changes

- Updated dependencies
  - @veecode-platform/gitlab-pipelines-common@1.2.0

## 1.3.0

### Minor Changes

- 24dcd5d: The backend finds the GitLab host of an entity in this order:

  1. The host of the entity's address in the catalog (`backstage.io/source-location`, or else `backstage.io/managed-by-location`), when it is `gitlab.com` or a host of `integrations.gitlab`.
  2. The only GitLab of `integrations.gitlab` that has a token. An entity that the catalog reads from a file or from another service works without an extra annotation.

  When neither gives a host, because `integrations.gitlab` has a token for several, the plugin answers with an error that names the entity and the annotation to set. If your portal has a token for more than one GitLab, add this annotation to the entities that the catalog reads from a file or from another service, those on `gitlab.com` included:

  ```yaml
  metadata:
    annotations:
      backstage.io/source-location: url:https://gitlab.example.com/example-org/example-app
  ```

- 7b41d6b: The permission `gitlab.pipeline.read.all` has effect only when the setting `gitlabPipelines.readAll` is true. It is false by default, because a policy that allows everything also grants the permission.

  If your portal grants `gitlab.pipeline.read.all`, add the setting to the app configuration. Without it, the people who hold the permission read only the entities that they own:

  ```yaml
  gitlabPipelines:
    readAll: true
  ```

  It also needs `permission.enabled: true`. When one of the two is missing, the backend log names it at startup. The owner of an entity needs neither.

## 1.2.0

### Minor Changes

- 314c777: Add the `gitlab.pipeline.read.all` permission. Its holder can read the pipelines, jobs, branches and teardown operations of any entity, without owning it. Write routes still require their own permission and ownership, and the grant is not evaluated when the permission framework is off. With the framework on, an allow-all policy also gives the grant; deny it explicitly if reads must stay with owners only. RBAC `superUsers` always hold it. The UI offers pipeline and job actions only to the entity's owner.

### Patch Changes

- A `spec.owner` without a namespace is now read as one of the entity's own namespace, as the catalog does. Before, the backend looked for it in `default`, so on an entity of another namespace a group of the same name in `default` passed as the owner, and the real owner was refused.
- Updated dependencies [314c777]
  - @veecode-platform/gitlab-pipelines-common@1.1.0
