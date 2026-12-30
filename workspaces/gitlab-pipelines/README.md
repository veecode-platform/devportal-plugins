# GitLab Pipelines Workspace

This workspace contains the GitLab Pipelines frontend, backend, and common
packages, plus a hosting app for development and testing.

The plugin displays a catalog entity's GitLab pipelines and jobs, and exposes
the supported pipeline and job actions: trigger, play manual jobs, retry, and
cancel. An action button is shown only to the entity's owner, and only when they
hold the permission of that action. The backend resolves the GitLab host and
project from the catalog entity instead of accepting an arbitrary project from
the browser.

## Security and authorization

The backend requires user credentials and resolves the requested catalog
entity. Then it checks the resource-scoped permission and the ownership, except
for a read by someone who holds `gitlab.pipeline.read.all`. The permissions are:

- `gitlab.pipeline.read` — list branches, pipelines, jobs, and teardown
  operations of an entity the caller owns.
- `gitlab.pipeline.read.all` — the same reads for any entity, owned or not, when
  `gitlabPipelines.readAll` is true. It is a basic permission (no resource type)
  and grants read only. A policy answers it with allow or deny: a conditional
  decision makes every read fail.
- `gitlab.pipeline.trigger` — create a pipeline and retry a pipeline.
- `gitlab.pipeline.play` — play a manual job with variables, and retry a job.
- `gitlab.pipeline.cancel` — cancel a pipeline or job.

Read routes accept `gitlab.pipeline.read` on an owned entity, or
`gitlab.pipeline.read.all`. Write routes accept only their own permission on an
owned entity; `gitlab.pipeline.read.all` never opens a write.

The backend evaluates `gitlab.pipeline.read.all` only with both of these in the
app configuration. Without either of them only the owner reads, and when one is
missing the backend log names it at startup:

```yaml
permission:
  enabled: true
gitlabPipelines:
  readAll: true # default false
```

`readAll` is false by default because a policy that allows everything also
grants `gitlab.pipeline.read.all`. With `readAll: true` and such a policy,
every signed-in user reads the pipelines of every entity that the catalog shows
them, unless the policy denies the permission explicitly. RBAC `superUsers`
always hold it: RBAC allows them before it reads any policy. See
[PDR-002](DECISIONS.md#pdr-002-read-all-permission-for-pipelines).

The entity is still resolved with the caller's own credentials, so an entity
the catalog hides from the caller is not found, whatever the grant. The project
comes from the entity's `gitlab.com/project-slug`, read with the integration's
token, so whoever can write an entity in the catalog chooses which project, on
any configured GitLab host, its readers see and its owner can run, play and
cancel.

The owner is `spec.owner`. An owner without a namespace is one of the entity's
own namespace, as in the catalog. An entity without an owner is readable only
with `gitlab.pipeline.read.all`, and no write route accepts it.

What `gitlab.pipeline.read.all` exposes: pipeline and job metadata (ids, ref,
commit sha, status, source, timestamps, web links), branch names and their
default and protected flags, and the teardown operations of an entity, including
the requester's entity reference and the operation's detail text. The read
routes never return job logs or pipeline and job variables. The reads go through
the integration token, not the caller's GitLab token, so a holder sees what that
token can read on each project.

An RBAC CSV policy can grant all four resource permissions to a developer role.
The role also needs catalog read access to the entities. The plugin resolves
each entity with the caller's credentials, so without `catalog.entity.read` the
catalog hides the entity. The last line of the example grants it:

```csv
p, role:default/developer, gitlab.pipeline.read, read, allow
p, role:default/developer, gitlab.pipeline.trigger, create, allow
p, role:default/developer, gitlab.pipeline.play, update, allow
p, role:default/developer, gitlab.pipeline.cancel, delete, allow
p, role:default/developer, catalog.entity.read, read, allow
```

To let a platform role read the pipelines of every entity without owning them,
set `gitlabPipelines.readAll: true` and grant the read-all permission. The role
also needs `catalog.entity.read`, for the same reason as above:

```csv
p, role:default/platform-reader, gitlab.pipeline.read.all, read, allow
p, role:default/platform-reader, catalog.entity.read, read, allow
```

The `integrations.gitlab` token must have the `api` scope. Use a GitLab group
or project access token owned by an account with Maintainer access to the
target project. The plugin never uses the signed-in user's GitLab token; all
GitLab API calls use the configured integration token from the backend.

The catalog entity must carry `gitlab.com/project-slug`. The GitLab host is the
one of the entity's address in the catalog (`backstage.io/source-location`, or
else `backstage.io/managed-by-location`), when it is `gitlab.com` or a host of
`integrations.gitlab`. For any other address, such as a file, it is the only
GitLab of `integrations.gitlab` that has a token. When several have one, the
plugin asks for the address of the repository in the entity:

```yaml
metadata:
  annotations:
    gitlab.com/project-slug: example-org/example-app
    backstage.io/source-location: url:https://gitlab.example.com/example-org/example-app
```

The entity's `spec.owner` must match the signed-in user's ownership entity refs,
either the user itself or a group it belongs to. The backend enforces this rule
for every operation, except the reads that `gitlab.pipeline.read.all` allows.

## Jobs card

The `GitlabJobs` card lists the entries of the `gitlab.com/jobs` annotation.
Each entry is a label and the name of a pipeline variable:

```yaml
metadata:
  annotations:
    gitlab.com/jobs: 'Deploy:DEPLOY,Rollback:ROLLBACK'
```

The annotation also accepts a JSON list, with a tooltip for each entry:
`[{"label": "Deploy", "tooltip": "Deploy to production", "var": "DEPLOY"}]`.

- **Run** creates a pipeline on the selected branch, with the variable set to
  `true`. While that pipeline is in progress the entry offers Stop, and Run
  comes back when the pipeline ends or waits for a manual job. An entry without
  a variable has a disabled button.
- **The icon** is the status of the pipeline that the entry started. The card
  reads it from GitLab every 10 seconds until the pipeline ends or waits for a
  manual job, and again when the card is refreshed. While GitLab does not
  answer, the last status stays and the wait grows to one minute. An entry that
  started no pipeline since the page was opened has a neutral icon.
- **Stop** cancels the pipeline that the entry started.

## Lifecycle reconciler

The backend can optionally track "teardown" operations. When a user plays a
manual job whose name matches the configured teardown job through this
plugin, the backend records a persistent operation and a scheduled
reconciler later deletes the catalog descriptor file from the project's
default branch, once it confirms the teardown job actually succeeded and was
not superseded by a later deploy. This lets a discovery-based catalog drop
the entity on its next scan.

The feature is off by default. Enable it with:

```yaml
gitlabPipelines:
  lifecycle:
    enabled: false # default false — feature fully off unless enabled
    teardownJobName: destroy # job name that marks a teardown
    catalogFile: catalog-info.yaml
    deployJobName: deploy # used for the supersede check
    reconcileIntervalSeconds: 60
```

Guardrails before the catalog file is deleted: the teardown job's pipeline
ref must be the project's default branch, and there must be no later
successful run of `deployJobName` after the teardown job finished. Either
guardrail failing marks the operation `superseded` or `failed` instead of
deleting anything.

A completed teardown deletes one file: the one at
`gitlabPipelines.lifecycle.catalogFile`, on the default branch of the project.
It is the same file whichever entity of that project started the teardown, and
every entity that the file declares leaves the catalog with it. Enable the
feature for projects whose file declares only what the teardown removes. Leave
it off for a repository that holds several independent applications.

A `GET .../teardowns` endpoint (same entity-anchored
prefix, read permission as above) lists the recorded operations.

The unregister commit message ends with `[skip ci]`, so deleting the catalog
file does not start a pipeline. Without it the pipeline runs on the deletion
commit and its deploy job reinstalls the service the teardown just destroyed.
The directive is the first of three layers: the scaffolder templates
additionally gate the deploy job on the catalog file still existing and
re-check the default branch at deploy time, because `[skip ci]` does not cover a human
retrying an older deploy job or a project whose CI policy ignores skip
directives. See [PDR-001](DECISIONS.md#pdr-001-unregister-commit-skips-ci).

The CI/CD tab (`GitlabPipelineList`) surfaces these operations in a
"Teardown Operations" card below the pipelines table: state (pending,
failed, superseded, consumed, flagged, each with its own icon and label),
who requested the teardown, when, and the short unregister commit sha once
an operation is `consumed`. The card renders nothing when the entity has no
teardown operations, which is also what the endpoint returns while the
feature is disabled.

## Proof 2 in the runner

Proof 2 runs in `devportal-local`. From this workspace, `yarn dev:dynamic`
exports the frontend and backend (embedding the private common package),
writes the runner's local plugin config and prints the exact `devportal-local`
command to run. The runner registers the example entity from `examples/`, so
its CI tab renders. The tab shows an error there that names
`integrations.gitlab[].token`, because the runner passes no GitLab token to the
portal. Exercising pipeline data and actions needs a test GitLab host and token
in the portal's configuration.

## Development

Run the workspace checks from this directory:

```sh
yarn install
yarn tsc
```

Build and export dynamic plugins with:

```sh
make build-dynamic
```

The backend export embeds the private common package and installs the private
runtime dependencies so the V3 installer can bundle them with its local
`npm pack` step; the common package does not need to be published to the
public registry.
