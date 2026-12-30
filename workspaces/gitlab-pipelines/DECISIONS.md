# Architecture Decision Records

Decisions taken while building the `@veecode-platform/backstage-plugin-gitlab-pipelines-*`
packages in this workspace.

## PDR-001: Unregister Commit Skips CI

**Date:** 2026-09
**Status:** Accepted

The lifecycle reconciler consumes a teardown operation by deleting the catalog
descriptor file from the project's default branch through the GitLab Files
API. That deletion is an ordinary commit on the default branch, so it starts
the project's own pipeline. In a live teardown, the pipeline
triggered by the unregister commit ran its `deploy` job and reinstalled the
service the `destroy` job had removed two minutes earlier.

The reconciler's existing "superseded by a later deploy" guardrail did not
help. It compares deploy jobs that finished _before_ the operation is consumed;
the resurrecting deploy is caused by the consumption itself and therefore
always happens after the check.

The unregister commit message now ends with the GitLab skip directive
(`[skip ci]`). GitLab evaluates the directive for API-created commits too, via
the Files API `commit_message` field, so no pipeline is created for the
deletion.

This is the first of three layers. The scaffolder templates additionally gate
the `deploy` job on the catalog descriptor file still existing, and re-check
the default branch at deploy time.

**Rationale:** the skip directive is the only layer that lives in the plugin
and the only one that stops the pipeline from being created at all, so it is
the cheapest and the most direct fix. It is not sufficient on its own: it does
not cover a human retrying an older deploy job, nor a project whose CI policy
ignores skip directives, which is why the template-side guards stay. Rejected
alternatives: re-running the supersede check after the delete (the deploy is
downstream of the delete, so the race cannot be closed by ordering); pushing
the deletion to a side branch and merging it (a merge commit on the default
branch triggers the same pipeline).

## PDR-002: Read-all permission for pipelines

**Date:** 2026-12
**Status:** Accepted

Reads were owner-only: a platform team could not see the pipelines of an entity
it does not own, without owning that entity too. The plugin adds
`gitlab.pipeline.read.all`, a basic permission (no resource type) that grants
read only.

The rule for read routes is `(gitlab.pipeline.read AND owner) OR
gitlab.pipeline.read.all`. The grant is an alternative to owner-read, not a
replacement, so owners read as before without it. Write routes keep their own
resource permission AND ownership and never consult the read-all grant, so it
cannot open a write.

The grant is not evaluated when `permission.enabled` is false. With the
framework off, the permissions service answers ALLOW to every request, so an
ALLOW-first check would hand the full read to every caller. The plugin reads the
root config flag and skips the grant in that case, leaving only the owner to
read. The entity is still resolved with the caller's credentials, so the
catalog's own visibility rules still apply.

The grant is not evaluated either unless `gitlabPipelines.readAll` is true, and
it is false by default. Many portals start with a policy that allows everything,
and the plugin cannot tell such an ALLOW from a grant given on purpose. The
setting is where an administrator says that the permission counts.

The UI offers action buttons only to the entity's owner, using the same
ownership relation the catalog uses. The backend stays the enforcement point;
the UI rule only avoids offering actions that the backend would refuse.

**Rationale:** a basic permission needs no entity to be checked, and the owner
rule stays the one place that decides writes. Rejected alternatives: a resource
permission for read-all (it would be checked per entity to answer a question
about all of them); adding read-all to the write permissions (it would open
writes); exposing job logs or variables through the read routes (a read-only
view of pipeline state does not need them, and they carry the most sensitive
data a pipeline holds).

**Consequence:** a holder of the grant sees what the integration token can read
on every project whose entity the catalog shows the caller. The read routes
expose pipeline and job metadata, branch names, and teardown operations with
their requester references. Grant it to roles that need that view, not to
every engineer by default.

With `gitlabPipelines.readAll` on, a policy that allows everything also grants
this permission. If some users must read only what they own, deny
`gitlab.pipeline.read.all` explicitly in that policy. RBAC `superUsers` always
hold it: RBAC allows them before it reads any policy.
