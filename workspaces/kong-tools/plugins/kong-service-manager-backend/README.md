# Kong Service Manager Backend

Backstage backend plugin that proxies requests to the
[Kong Admin API](https://docs.konghq.com/gateway/latest/admin-api/),
letting catalog entities manage their Kong services, routes, and plugins
from the Backstage UI.

## Features

- Query Kong service information linked to catalog entities
- Full CRUD for routes on a Kong service
- Add, update, and remove plugins on services and routes
- Retrieve available plugins and their configuration schemas
- Support for multiple Kong instances with different auth methods
- Kong workspace support

## Installation

This plugin ships as an OCI artifact through `devportal-plugin-export-overlays`.
DevPortal installs it from `quay.io/veecode`; see the [root README](../../../../README.md)
for the distribution flow.

## Configuration

### Register the plugin

The plugin uses the new Backstage backend system. Add it to
`packages/backend/src/index.ts`:

```ts
const backend = createBackend();
// ...existing plugins...
backend.add(import('@veecode-platform/backstage-plugin-kong-service-manager-backend'));
backend.start();
```

### `app-config.yaml`

Add one or more Kong instances under the `kong` key:

```yaml
kong:
  instances:
    - id: default
      apiBaseUrl: ${KONG_ADMIN_URL} # e.g. http://localhost:8001
      # workspace: default          # optional Kong workspace
      auth:
        kongAdmin: ${KONG_ADMIN_TOKEN}
```

#### Configuration reference

| Field | Type | Required | Description |
|---|---|---|---|
| `kong.instances[].id` | `string` | Yes | Unique identifier for this Kong instance. |
| `kong.instances[].apiBaseUrl` | `string` | Yes | Kong Admin API base URL. |
| `kong.instances[].workspace` | `string` | No | Kong workspace name. |
| `kong.instances[].defaultTags` | `string[]` | No | Tags merged into every entity created or retagged through this instance (e.g. `["devportal-managed"]` to keep portal-created entities out of a tag-scoped reconciler's diff). No default. |
| `kong.instances[].auth.kongAdmin` | `string` | Conditional | Token sent as the `Kong-Admin-Token` header. Use this **or** `custom`. |
| `kong.instances[].auth.custom.header` | `string` | Conditional | Custom auth header name. |
| `kong.instances[].auth.custom.value` | `string` | Conditional | Custom auth header value. |

#### Multiple instances

```yaml
kong:
  instances:
    - id: development
      apiBaseUrl: http://kong-dev:8001
      auth:
        kongAdmin: ${KONG_DEV_TOKEN}
    - id: production
      apiBaseUrl: https://kong-prod.example.com:8001
      workspace: prod
      auth:
        custom:
          header: Authorization
          value: Bearer ${KONG_PROD_TOKEN}
```

### Prerequisites

Promote-to-code (turning an experimental Kong plugin change into a merge
request against the service's chart) renders the target chart with
`helm template` before writing, to verify the generated chart reproduces the
live config. **The `helm` CLI is not bundled with this plugin** — the
deployment running the backend must provide it and point
`kong.promotion.helmPath` at it:

```yaml
kong:
  promotion:
    enabled: true
    helmPath: /opt/helm/helm      # default: "helm" (resolved on PATH)
    helmTimeoutSeconds: 60         # default: 60
    editInCode: true               # default: false — see below
```

`kong.promotion.editInCode` (default `false`) additionally offers **edit in
code** for a plugin already owned by the chart and managed by the Kong Ingress
Controller: the portal opens a merge request that changes the plugin's values in
the chart instead of writing to the gateway. It uses the same `helm` render
check, and each edit is gated on the controller's ownership tag and refuses
fields the chart can't reproduce. See
[Applying changes to Kong](../../docs/applying-changes-to-kong.md).

The backend probes `helm` once at startup (and again, lazily, on every
gated request while it stays unavailable — no restart needed once fixed) by
running `helm version --short` with no environment override, so this probe
inherits the process's own `$HOME`. It's the render check that runs during
promote/preview (`helm template`) that never falls back to `$HOME`: each
invocation gets its own scratch directory via `HELM_CACHE_HOME`,
`HELM_CONFIG_HOME`, and `HELM_DATA_HOME`, since the portal typically runs
with a read-only root filesystem.

**The target chart must render with its default values.** The check runs
exactly `helm template <release> chart/` — no `--set`, no extra values files —
so a chart whose templates `required` a value that only CI supplies (a typical
one: `image.tag` pinned to the commit SHA at deploy time) aborts the render and
the promote/preview fails with the helm error. Give such values a legitimate
default (`{{ .Values.image.tag | default .Chart.AppVersion }}`) and keep the
"must be pinned" guard in the deploy pipeline instead. Assumption this check
relies on: values that only CI overrides never influence the rendered
`KongPlugin` objects — only those are compared.

**The target chart must attach the plugin to the route.** Promote generates the
`KongPlugin` as `<release name>-<plugin type>`. A `KongPlugin` acts only where
another resource names it, so the check also looks in the rendered chart for:

- an entry that ends in `-<plugin type>` in a `konghq.com/plugins` annotation; or
- an `ExtensionRef` filter of an `HTTPRoute` that names such a `KongPlugin`.

Without one, preview and promote are refused and the experimental plugin stays.
For example, this Ingress template attaches the rate limit once the promotion
adds its values:

```yaml
metadata:
  annotations:
    {{- if (.Values.kongPlugins).rateLimiting }}
    konghq.com/plugins: {{ .Release.Name }}-rate-limiting
    {{- end }}
```

If the attachment is outside the chart, or depends on values that only the
deploy provides, turn this part of the check off:

```yaml
kong:
  promotion:
    requireAttachment: false # default: true
```

The check accepts the annotation on any resource. On a `Service` it attaches the
plugin to the service, not to the route, and the finalizer reads the route: such
a promotion ends as `failed` even with the plugin active on the service.

**The generated chart carries a fixed set of fields per plugin type.** Preview
and promote refuse (400) an experiment that has a value in any other field, and
name the fields. A field that is null or has the default of Kong's plugin schema
does not count.

| Plugin | Carried from the live config | Set by the template |
|---|---|---|
| `rate-limiting` | `minute` | `policy: local` |
| `correlation-id` | `header_name`, `generator`, `echo_downstream` | |

**The deploy job must declare a GitLab `environment:`.** The promotion
finalizer decides "the merge was deployed" from the GitLab *deployments* API
(a successful deployment of the default branch created at or after the merge —
PDR-019), not from pipeline status: a pipeline with a blocking manual job
(e.g. a teardown job with `allow_failure: false`) reports `manual`, never
`success`. Without an `environment:` on the deploy job no deployment is
recorded, and the finalizer falls back to "a successful pipeline for a commit
at or after the merge" — which such pipelines never satisfy.

**The experimental plugin is deleted when the merge request is merged**, not
when the deploy lands (PDR-020). Kong allows one plugin per (type, route), so
an experiment still on the route when the merged chart reaches the gateway
makes the ingress controller fail to create the code-owned plugin — and a
DB-backed Kong stops syncing the whole dataplane, not just that plugin. The
finalizer therefore removes the experiment at merge and never recreates it:

| State | What it means |
|---|---|
| `awaiting-deploy` | Merged, experiment removed, waiting for the deploy. No timeout: the route runs without the plugin until the chart lands. |
| `applying` | Deployed; waiting for the code-owned plugin to match the promoted config. |
| `codified` | The code-owned plugin converged. Terminal. Shown only while the live plugin is code-owned; a portal-managed plugin of the same type appearing later is a new experiment (PDR-021). When the live plugin also carries the Kong Ingress Controller's ownership tag, the frontend renders it as code-owned **and editable** — the "Edit in code" action, not a bare terminal badge (PDR-021 Refinement, PDR-024). |
| `failed` | `applyTimeoutMinutes` elapsed without convergence, or the route answered 404 for longer than the confirmation window and the instance still lists its routes (PDR-028). Terminal, and nothing is restored — the record's `detail` says what to check. Fix the chart, revert the merge request, or check that the route still exists and that the instance's base URL is right. |
| `aborted-teardown` | The service was torn down mid-promotion: project archived, deleted, or unregistered (`catalog-info.yaml` was at the root of the default branch when the promotion was opened, and is gone; PDR-023, PDR-029). Leftover experiment removed (nothing to remove when the route itself is gone, PDR-028), merge request closed, branch deleted. Terminal. |
| `discarded` | The merge request was closed without merging (or the promotion discarded from the UI): the plugin is a plain experiment again and the promotion branch is deleted (PDR-022). Also the end of a request refused because the merge request of another route is open for the same plugin type in the repository; that merge request and its branch stay. Terminal. |

**The teardown signal is `catalog-info.yaml` at the root of the repository.**
A repository that keeps its catalog file elsewhere, or under another name, can
promote plugins as any other. The finalizer cannot see when such a service is
unregistered: close the merge request by hand if that happens while it is open.
The same applies when GitLab did not answer about the file as the promotion was
opened; the backend log has a warning for it.
An archived or deleted project still ends the promotion.

Moving or renaming a `catalog-info.yaml` that is at the root also ends a
promotion in progress, even after the merge. Do it once the promotion is
`codified`, or discard the promotion first while its merge request is open.

Where pipelines are fast, lower `kong.promotion.reconcileIntervalSeconds`
(e.g. `30`): a deploy that lands before the finalizer has seen the merge
collides with the experiment for at most one tick, then self-heals.

If `helm` can't be found or run, the plugin doesn't fail to start: routes
that don't render a chart (browsing services, routes, and plugins; the
promotion finalizer, which reads Kong's Admin API rather than rendering)
keep working normally. Only `POST .../promote` and
`POST .../promote/preview` are affected, and they respond `503` with an
actionable message instead of a raw error. The frontend also disables the
"Promote to code" button with the same message as a tooltip once it detects
this via `GET /:instance/promotion/capabilities`.

**Worked example (generic Kubernetes):** copy a pinned `helm` binary into the
backend's pod with an init container, and point `helmPath` at the mounted
copy:

```yaml
initContainers:
  - name: helm-provision
    image: alpine/helm:3.15.0
    command: ['cp', '/usr/bin/helm', '/opt/helm/helm']
    volumeMounts:
      - name: helm-bin
        mountPath: /opt/helm
containers:
  - name: backend
    # ...
    volumeMounts:
      - name: helm-bin
        mountPath: /opt/helm
        readOnly: true
volumes:
  - name: helm-bin
    emptyDir: {}
```

```yaml
kong:
  promotion:
    helmPath: /opt/helm/helm
```

### Edit in code

A plugin already reconciled onto Kong by an external controller (e.g. the
Kong Ingress Controller, from the service's own chart) is **code-owned**
(PDR-017) and read-only in the portal — there's no live experiment to
promote. `kong.promotion.editInCode` lets the portal edit such a plugin
directly instead: the user edits its config in the portal form, and the
backend opens a merge request with the edited config, with **no experiment
ever created, tagged, or frozen in Kong** for it.

| Field | Type | Required | Description |
|---|---|---|---|
| `kong.promotion.editInCode` | `boolean` | No | Enables editing an already code-owned route plugin by opening a merge request against the edited config. `false` by default — a code-owned plugin stays read-only. |

```yaml
kong:
  promotion:
    enabled: true
    editInCode: true
```

Edit in code is offered only for a plugin that carries the Kong Ingress
Controller's `managed-by-ingress-controller` tag. "Not portal-managed" is a
wider set than that — a plugin created straight through the Admin API matches
it too — and the finalizer only ever recognizes convergence on a
controller-managed plugin, so a merge request for any other plugin could
never finish. Those are refused with `400`.

Only the plugin's chart **values** are edited, never the template that reads
them. If the service's chart routes the field through `values.yaml` (the
golden-path shape), the merge request is a one-line values change; if the
chart hardcodes the field, the edit cannot be reproduced and the request is
refused (409) — edit that plugin directly in the chart instead. A chart that
declares the same plugin type more than once is refused the same way, since
the backend cannot tell which manifest an edit would change.

The record this writes carries `mode: 'code-only'` (as opposed to the
default `experiment`) and is otherwise reconciled by the same finalizer
states — `mr-open`, `awaiting-deploy`, `applying`, `codified`/`failed` — but
every Kong write the finalizer would normally make for an experiment (tag
removal, deleting the experimental plugin) is skipped for it, since none of
those ever happened.

### Annotate your catalog entities

Add the `kong-manager/service-name` annotation to any Component that should
display Kong data:

```yaml
apiVersion: backstage.io/v1alpha1
kind: Component
metadata:
  name: my-service
  annotations:
    kong-manager/service-name: my-kong-service
spec:
  type: service
  owner: team-a
```

Promote, edit in code, remove from code and their previews write to the repository
of the entity that the request names, so they check it first:

- `kong-manager/service-name` names the Kong service in the request.
- `kong-manager/instance`, when the entity has it, lists the Kong instance. An
  entity without it covers every configured instance. Set it when two instances
  have different services with the same name.
- The route belongs to that service in Kong.

The check trusts the catalog. A user who can register an entity can give it any
annotation, so restrict who registers entities (`catalog.rules`, the
`catalog.location.create` permission) as you restrict `kong.plugin.promote`.
Discarding a promotion names no entity, and needs only `kong.plugin.promote`.

### Who can read plugin configurations

`kong.plugins.read` returns the configuration of the plugins attached to any
service or route, as Kong's Admin API gives it. That includes credentials when
Kong stores them in plain text, so grant it only to users who may see them.

## API endpoints

All endpoints are served under `/api/kong-service-manager-backend`.

### Health

| Method | Path | Description |
|---|---|---|
| `GET` | `/health` | Health check (unauthenticated). |

### Instances

| Method | Path | Description |
|---|---|---|
| `GET` | `/instances` | List configured Kong instances (`id`, `apiBaseUrl`, `workspace`, `description`, `defaultTags`). |

### Services

| Method | Path | Description |
|---|---|---|
| `GET` | `/:instance/services/:serviceName` | Get service info. |
| `GET` | `/:instance/services/:serviceName/plugins/associated` | List plugins on a service, with their configuration (`kong.plugins.read`). |

### Routes

| Method | Path | Description |
|---|---|---|
| `GET` | `/:instance/services/:serviceName/routes` | List routes for a service. |
| `GET` | `/:instance/services/:serviceName/routes/:routeId` | Get a single route. |
| `POST` | `/:instance/services/:serviceName/routes` | Create a route. |
| `PATCH` | `/:instance/services/:serviceName/routes/:routeId` | Update a route. |
| `DELETE` | `/:instance/services/:serviceName/routes/:routeId` | Delete a route. |

### Service plugins

| Method | Path | Description |
|---|---|---|
| `GET` | `/:instance/plugins` | List available plugins. |
| `GET` | `/:instance/services/plugins/:pluginName/fields` | Get plugin schema. |
| `POST` | `/:instance/services/:serviceName/plugins` | Add plugin to service. |
| `PATCH` | `/:instance/services/:serviceName/plugins/:pluginId` | Update service plugin. |
| `DELETE` | `/:instance/services/:serviceName/plugins/:pluginId` | Remove service plugin. |

### Route plugins

| Method | Path | Description |
|---|---|---|
| `GET` | `/:instance/routes/:routeId/plugins/associated` | List plugins on a route, with their configuration (`kong.plugins.read`). |
| `POST` | `/:instance/routes/:routeId/plugins` | Add plugin to route. |
| `PATCH` | `/:instance/routes/:routeId/plugins/:pluginId` | Update route plugin. |
| `DELETE` | `/:instance/routes/:routeId/plugins/:pluginId` | Remove route plugin. |

### Promotion

| Method | Path | Description |
|---|---|---|
| `GET` | `/:instance/promotion/capabilities` | Runtime capabilities for promote-to-code and edit-in-code: helm availability, whether `editInCode` is enabled, and the list of supported plugin adapters — see [Prerequisites](#prerequisites). |
| `POST` | `/:instance/services/:serviceName/routes/:routeId/plugins/:pluginId/promote` | Promote an experimental route plugin to code, or (when the plugin is code-owned and edit-in-code applies) edit it in code: opens a merge request against the service's chart and returns the resulting promotion record. `503` if `helm` is unavailable, `400` when the generated chart would lose fields of the live config, `409` on a conflicting/no-op edit or an already-open promotion. |
| `POST` | `/:instance/services/:serviceName/routes/:routeId/plugins/:pluginId/promote/preview` | Side-effect-free dry run of promote: renders the generated chart edit and returns its files plus the normalized config, without opening a merge request or persisting a record. |
| `DELETE` | `/:instance/services/:serviceName/routes/:routeId/plugins/:pluginId/promote` | Discard the active promotion for a route plugin: closes its merge request (if open, and if its description names this route) and removes the experimental tag. `404` if there is no active promotion. |
| `GET` | `/:instance/services/:serviceName/routes/:routeId/plugins/:pluginId/promotions` | List promotion records for a route plugin. |

## RBAC note

Role-Based Access Control (RBAC) and workspaces are **Kong Enterprise** features.
They are available on Kong Gateway (Enterprise) and Kong Konnect, but **not** on Kong OSS.
If your Kong Admin API is protected by RBAC, the token supplied in `auth.kongAdmin` (or
the custom header) must carry the appropriate permissions for the endpoints this
plugin calls.

See the [Kong RBAC documentation](https://developer.konghq.com/gateway/entities/rbac/)
for details on configuring roles and permissions.

You can leave them both empty if your Kong Admin API does not require authentication (as in Kong OSS).

**Note:** it is custom practice to create Kong service and routes for the Admin API itself,
so that you can control access to it via "homemade" RBAC using the bundled OSS plugins. This strategy can be refined to the point of partially exposing the Admin API, but we will not cover this in this documentation.

## Dynamic Plugin Wiring

This plugin ships as an OCI artifact through `devportal-plugin-export-overlays`.
DevPortal installs it from `quay.io/veecode`; see the [root README](../../../../README.md)
for the distribution flow.

**VeeCode DevPortal** already bundles the dynamic plugin as a pre-installed plugin with default configs, so it can be alternatively be loaded just using a local path:

```yaml
plugins:
  - package: ./dynamic-plugins/dist/backstage-plugin-kong-service-manager-backend-dynamic
    disabled: false
```

## Development

Start the plugin in standalone mode for local development:

```bash
cd workspaces/kong-tools
yarn --cwd plugins/kong-service-manager-backend start
```

The standalone server reads configuration from `app-config.yaml` and starts
on port **7007**. You can test with:

```bash
curl http://localhost:7007/api/kong-service-manager-backend/health
curl http://localhost:7007/api/kong-service-manager-backend/default/services/my-service
```

## License

Apache-2.0
