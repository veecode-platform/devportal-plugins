# @veecode-platform/backstage-plugin-kong-service-manager-backend

## 1.7.0

### Minor Changes

- The Kong plugins run on Backstage 1.54.9 with the checks of the 1.6 releases, and of 1.3.0 of the scaffolder module.

  Without `kong.plugins.read`, the Plugins tab and the plugins of a route name the missing permission and do not call the backend. The Service and Routes tabs keep working. A `403` of the backend names the permission that it requires.

  What to configure when you come from 1.5.x, or from 1.2.0 of the scaffolder module:

  - `deckCommand` of `veecode:kong:deck:sync` accepts `deck gateway sync` only. List any other command that your templates pass in `scaffolder.actions.veecode.kong.deck.allowedSyncCommands`.
  - A promotion requires a chart that attaches the plugin. If your charts are attached from outside, set `kong.promotion.requireAttachment: false`.

### Patch Changes

- Updated dependencies
  - @veecode-platform/backstage-plugin-kong-service-manager-common@1.5.5

## 1.6.1

### Patch Changes

- Preview and promote refuse an experimental plugin whose live config has a value that the generated chart does not carry,
  and name the fields. For `rate-limiting` the chart carries `minute` and sets `policy: local`. Fields that are null or have
  the default of Kong's plugin schema do not count.
- A promotion takes over an open merge request only when the merge request names its route. A promotion or a removal
  refused because another route has the merge request open ends as `discarded`, and can be started again later. Discarding a
  promotion closes only a merge request that names its route.
- The README says that `kong.plugins.read` returns the configuration of the attached plugins, credentials included when
  Kong stores them in plain text.

## 1.6.0

### Minor Changes

- 85c3a73: Promoting an experimental plugin now requires a chart that attaches it: an entry in a `konghq.com/plugins` annotation, or
  an `ExtensionRef` filter of an `HTTPRoute`. Preview and promote refuse a chart that renders the `KongPlugin` but attaches
  it nowhere, and the experimental plugin stays on the route.

  If your charts are attached from outside, or only with values that the deploy provides, set
  `kong.promotion.requireAttachment: false` to promote as before.

### Patch Changes

- 9fd2348: The backend answers 400 to a request whose service, route or plugin is `.` or `..`. Names with dots, such as
  `orders.v1`, work as before. Nothing to configure.
- 6ee3f16: Promote, edit in code, remove from code and their previews check that the entity in the request owns the route: its
  `kong-manager/service-name` annotation names the Kong service, its `kong-manager/instance` annotation lists the instance
  when present, and the route belongs to the service. The Kong tab already sends matching values.

  A script that calls these endpoints must send the entity that declares the service, and the service name exactly as in the
  annotation.

- 1fd80e4: The promotion merge request and the review dialog say what the merge does: the portal removes the experimental plugin
  when the merge request is merged, and the route runs without the plugin until the chart is deployed. The behaviour is the
  same as before.
- 8736024: Promoting a plugin in a repository without a `chart` folder says that the folder is missing. When GitLab answered 404 for the folder, the message was "GitLab request failed with status 404".
- 1ab7b49: A promotion is ended as a teardown for a missing `catalog-info.yaml` only when the repository had that file at its root
  when the promotion was opened. Services whose catalog file is elsewhere, as in a monorepo, keep their plugin and their
  merge request.

  Promotions that are already open when you upgrade have no record of the file. If one of those services is unregistered
  before its merge request is merged, close the merge request by hand. Archived and deleted projects still end their
  promotions.

## 1.5.5

### Patch Changes

- Registers the 14 `kong.*` permissions in the permissions registry, so the permission metadata endpoint publishes them and the RBAC UI lists them.
