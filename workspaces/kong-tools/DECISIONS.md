# Architecture Decision Records

Decisions taken during the migration of kong-service-manager plugins from
[platform-backstage-plugins](https://github.com/veecode-platform/platform-backstage-plugins)
to the new `@veecode-platform/backstage-plugin-kong-service-manager-*` packages.

## PDR-001: New Backstage Backend System

**Date:** 2025-01
**Status:** Accepted

The old plugin supported both the legacy (`createRouter`) and new backend
systems. The new implementation targets **only** the new Backstage backend
system (`createBackendPlugin`).

**Rationale:** The legacy backend system is deprecated. Shipping only the new
system reduces maintenance surface and aligns with Backstage direction.

## PDR-002: Drop Controller Layer

**Date:** 2025-01
**Status:** Accepted

The old backend used a controller layer (`KongController`, `ServiceController`,
`RoutesController`, `PluginsController`) that mixed permission checks with
request handling.

The new backend uses a flat **router + service** pattern: the Express router
handles HTTP concerns and Zod validation, then delegates to
`KongServiceManagerService` for Kong Admin API calls.

**Rationale:** Simpler code, fewer abstractions. Permission enforcement is
deferred to a later phase (see PDR-004) and will be added as middleware, not
embedded in controllers.

## PDR-003: Zod Validation on All Mutation Endpoints

**Date:** 2025-01
**Status:** Accepted

Every POST/PATCH/DELETE endpoint validates path params and request body with
Zod schemas before calling the service layer.

**Rationale:** Catches malformed requests early, provides clear error messages,
and serves as living documentation for the API contract.

## PDR-004: Defer Permission Enforcement

**Date:** 2025-01
**Status:** Superseded by PDR-010

The 12 core permissions are **defined** in the common library but are **not
enforced** in the backend router yet. Enforcement is planned for Phase 6.

**Rationale:** Get the core CRUD working and tested first. Permissions add
complexity that is easier to layer on once the base is stable.

## PDR-005: Simplified Permission Set

**Date:** 2025-01
**Status:** Accepted

The old implementation defines 22 permissions including per-category plugin
permissions (AI, Auth, Security, etc.) and spec permissions. The new
implementation starts with 12 core permissions covering read/write for
services, routes, and plugins.

**Rationale:** Category-level permissions are a power-user feature. Starting
with a smaller, simpler set reduces initial complexity. Additional permissions
can be added in Phase 9 without breaking changes.

## PDR-006: Defer OpenAPI Spec and Git Integration

**Date:** 2025-01
**Status:** Accepted

The old plugin includes a full OpenAPI spec viewer with Git-based PR workflows
(GitHub and GitLab providers). This is **not** included in the initial
migration.

**Rationale:** The spec/Git integration is the most complex feature in the old
plugin and touches external systems (GitHub API, GitLab API). Deferring it
lets us ship a solid core faster. Planned for Phases 7-8.

## PDR-007: Context-Based State Management

**Date:** 2025-01
**Status:** Accepted

The frontend uses a single React Context with `useReducer` for global state
management (`KongServiceManagerContext`), rather than per-component local
state or a third-party state library.

**Rationale:** Keeps dependencies minimal. The plugin state is modest in size
(one service, its routes, its plugins) and fits well in a single context.
The reducer pattern makes state transitions explicit and testable.

## PDR-008: Plugin Category Mapping in Frontend Client

**Date:** 2025-01
**Status:** Accepted

The mapping of Kong plugin names to UI categories (authentication, security,
traffic-control, etc.) lives in the frontend `KongServiceManagerClient`, not
in the backend or common library.

**Rationale:** This is purely a UI concern. The backend returns raw Kong data;
the frontend decides how to present it. If the mapping needs to be shared
later (e.g., for category-level permissions), it can be moved to common.

## PDR-009: Single Package for Frontend Plugin

**Date:** 2025-01
**Status:** Accepted

Unlike some Backstage plugins that split into `-react` (hooks/context) and
main (components) packages, kong-service-manager ships as a single frontend
package.

**Rationale:** The plugin is self-contained. There is no need for other
plugins to consume its hooks or context. A single package is simpler to
publish and consume.

## PDR-010: Permission Enforcement and Role-Based Policy

**Date:** 2025-02
**Status:** Accepted (supersedes PDR-004)

All 12 core permissions are now **enforced** in the backend router via an
`authorize()` helper that checks each request against the Backstage permission
system. The frontend uses a `useKongPermissions` hook to conditionally
render mutation buttons.

A custom `KongPermissionPolicy` replaces the default allow-all policy. It maps
three user profiles (admin, operator, viewer) to three role groups
(kong-admins, kong-operators, kong-viewers) with increasing restrictions.

**Rationale:** The core CRUD is stable and tested. Adding enforcement now
completes the security model before moving to spec/Git integration.

## PDR-011: DEVPORTAL_USER Env Var for Local Profile Switching

**Date:** 2025-02
**Status:** Accepted

The guest auth provider is configured with
`userEntityRef: user:default/${DEVPORTAL_USER:-admin}`, allowing developers to
impersonate any user profile by setting a single environment variable.

**Rationale:** No real auth backend exists in the dev workspace. Rather than
building multi-user auth infrastructure, a simple env var lets developers
test all three permission profiles with a backend restart. The permission
policy, catalog entities, and auth identity all use the same user references,
so the full chain works end-to-end.

## PDR-012: Promotion Records Use a Surrogate PK plus an Idempotency Key

**Date:** 2026-09
**Status:** Accepted

The `promotions` table uses a surrogate integer primary key, a unique
`idempotency_key` column, and a nullable `mr_ref` set when the promotion
transitions to `mr-open`. The implementation plan originally described a
primary key that changed value from a provisional uuid to
`<project-id>-<mr-iid>` once the MR existed, while also serving as the
retry-dedupe key.

**Rationale:** Those two roles contradict each other — at promote time the MR
does not exist, so an MR-derived key cannot dedupe pre-MR retries, and a
mutating primary key complicates any later foreign key. The idempotency key is
server-generated on the first attempt; retry safety comes from the at-most-one
active promotion per (instance, route, plugin type) invariant, so a repeated
promote resumes the active record instead of opening a second MR.

## PDR-013: FileEdit Is a Two-Variant Type; the Ingress Annotation Is Not an Edit

**Date:** 2026-09
**Status:** Accepted

Adapters emit `FileEdit` values of exactly two kinds: `{ op: 'merge' }` into
`chart/values.yaml` and `{ op: 'create' }` of
`chart/templates/kongplugin-<type>.yaml`. The Ingress `konghq.com/plugins`
annotation is never a third edit — the golden-path chart's own Ingress
template composes it from whichever `kongPlugins.*` values keys are present.

**Rationale:** Keeps adapters pure functions of the live plugin config with no
chart context, and keeps the equivalence check (`renderCheck`) comparing the
one artifact that matters — the rendered `KongPlugin` manifest — rather than
chasing annotation formatting.

## PDR-014: MR Coordinates Ride the `detail` Column

**Date:** 2026-09
**Status:** Accepted

The promote endpoint packs the MR coordinates
(`{ host, projectSlug, projectId, iid }`) as JSON into the promotion record's
existing `detail` column at the `mr-open` transition; discard reads them back
to close the MR.

**Rationale:** Avoids a schema change for data only needed while a promotion
is discardable. Constraint on the finalizer (P4): it must not clobber `detail`
on any transition where the record can still be discarded; once the MR is
merged, `detail` is free for human-readable failure diffs.

## PDR-015: Finalizer Advances One State Per Tick and Leaves Coordinate-less Drafts Alone

**Date:** 2026-09
**Status:** Accepted

The promotion finalizer (P4) advances each active record at most one state per
scheduled tick — no same-tick chaining across `mr-open → awaiting-deploy →
applying → codified`. Drafts that crashed before any repo/MR coordinates were
persisted are never reaped: the route stays frozen via the active-promotion
lookup, and re-invoking promote resumes the same record. Teardown detection is
project-level only (project archived or 404); entity-level detection would
require an `entity_ref` column and is deferred until a concrete need.

Amendment to PDR-014: the promote endpoint now persists the repo coordinates
(`{ host, projectSlug, projectId }`) into `detail` immediately after repo
resolution — before the MR exists — so the finalizer's draft-orphan probe can
find an already-opened MR after a crash. PDR-014's constraint stands: the
finalizer never clobbers `detail` while the record is still discardable.

**Rationale:** One-state-per-tick keeps every transition individually
crash-safe and observable (worst case ~4 ticks ≈ 4 minutes at the default 60s
interval, which the spec's "no manual step" acceptance still satisfies).
Reaping coordinate-less drafts would require distinguishing "abandoned" from
"in flight", which the record cannot express; resuming on re-promote is the
safe recovery path.

## PDR-016: Promotion Preview Is a Side-Effect-Free Twin of Promote; `detail` Reaches the Client Only on Failure

**Date:** 2026-09
**Status:** Accepted

The promote flow gained a dry-run twin,
`POST .../plugins/:pluginId/promote/preview`: identical permission gate,
adapter lookup, chart materialization and renderCheck as promote, but no store
write, no branch/commit/MR, no Kong tagging. It returns the post-edit contents
of only the files the adapter's edits touch, plus the normalized config — this
is what the review dialog renders as the "generated YAML" side of the diff.
A renderCheck mismatch is `400` on preview (a validation outcome of the dry
run) while remaining `409` on promote (a conflict mid-flow).

The promotion DTO exposes `detail?: string` only when the record's state is
`failed-restored`; in every other state the column is omitted from responses.

**Rationale:** Synthesizing the generated YAML client-side would reimplement
`toChartEdits` and drift from what renderCheck actually verifies the moment an
adapter changes; the server is the single source of the rendered truth. The
`detail` column doubles as internal bookkeeping (PDR-014: MR coordinates while
discardable) — exposing it unconditionally would leak plumbing to the client,
so it crosses the API boundary only in the one state where it carries the
human-readable failure diff.

## PDR-017: Plugin Ownership Is Derived From Instance defaultTags, Not Stored

**Date:** 2026-09
**Status:** Accepted

Promotion only makes sense for a route plugin the portal itself created
("portal-managed") — not one reconciled onto Kong by an external controller
(e.g. the Kong Ingress Controller) from the service's chart ("code-owned").
Ownership is derived, not a stored field: an instance configuring
`kong.instances[].defaultTags` is treated as marking every entity it creates
with those tags (`KongServiceManagerService.tagsForCreate`), so a plugin is
portal-managed iff its own tags carry all of the instance's `defaultTags`.
An instance with no `defaultTags` configured has no ownership signal, so
every plugin on it is treated as promotable — today's behaviour, unchanged.

`resolvePromotableRoutePlugin` (shared by the promote and preview endpoints)
refuses a code-owned plugin with a `400`. The frontend mirrors the same
derivation in `derivePromotionBadge`: a route plugin with no promotion
history renders `code-owned` instead of `experimental` when it fails the
tag check, and `PluginCard` hides both Promote and Discard for it — read
only, same as a `codified` plugin, but without a promotion record.

**Rationale:** A stored ownership flag would need to be set at creation time
and kept in sync with tag edits made outside the portal; deriving it from
tags already present on every read keeps ownership a projection of Kong's
own state rather than a second source of truth that can drift from it. Tying
the signal to the same `defaultTags` the portal already writes at create
time (ADR predates this doc — see `KongInstanceConfig.defaultTags`) means an
operator who has not opted into tagging gets no gate at all, matching the
plugin's existing "stays unopinionated about coexistence strategy" stance.

Refinement (2026-09-17, see PDR-021's Refinement and PDR-024): "read only"
above is no longer unconditional. A code-owned plugin whose live tags carry
the Kong Ingress Controller's ownership tag renders `code-owned` with
`editableInCode: true` and gets the "Edit in code" action instead of pure
read-only (`promotionBadge.ts`'s `derivePromotionBadge`, `PluginCard.tsx`'s
`showEditInCode`) — the same derivation also applies to a `codified` record
whose plugin is KIC-managed.

## PDR-018: Helm Is a Declared Deployment Prerequisite, Detected at Startup

**Date:** 2026-09
**Status:** Accepted

`renderCheck` (PDR-013, used by both promote and preview) shells out to
`helm template` to verify a generated chart reproduces the live config. A
production deployment hit this as a `500 helm CLI not found on PATH` on the
preview endpoint — the portal image doesn't bundle helm, and that dependency
was never declared. `kong.promotion.helmPath` (default `helm`, resolved on
PATH) and `kong.promotion.helmTimeoutSeconds` make the prerequisite
explicit; the backend probes it once at startup, logs a warning naming the
configured path when it's missing, and gates `POST .../promote` and
`POST .../promote/preview` on the result — `503` with an actionable message
instead of a raw exec failure deep inside `renderCheck`. The gate re-probes
lazily on every gated request while unavailable, so a deployment that fixes
the prerequisite recovers without a backend restart, and stops re-probing
once healthy. `GET /:instance/promotion/capabilities` exposes the same
result so the frontend can disable "Promote to code" with the identical
message as a tooltip instead of letting the user hit the 503. Every `helm
template` invocation runs against a per-call scratch directory
(`HELM_CACHE_HOME`/`HELM_CONFIG_HOME`/`HELM_DATA_HOME`), since the portal
runs with a read-only root filesystem and helm's defaults for those write
under `$HOME`.

Options considered: bundling a pinned `helm` binary in the npm package (ties
a binary release to every plugin version bump, and gives the package
platform-specific variants); a from-scratch JS re-implementation of `helm
template` (large surface, permanent drift risk against real Helm semantics);
moving the render to CI instead of the backend (breaks the promote/preview
request-response cycle — the equivalence check is inline for a reason: a
mismatch aborts before any write). Declared prerequisite plus graceful
degradation keeps the real Helm engine (no semantic risk) while making the
dependency visible and the failure mode actionable instead of silent.

## PDR-019: "Deployed" Means a Successful GitLab Deployment, Not a Successful Pipeline

**Date:** 2026-09
**Status:** Accepted

The finalizer's `awaiting-deploy → applying` transition (design 02: "wait for
the merged deploy to succeed; never assume merge means applied") was keyed on
a *pipeline* with `status=success` for a commit at or after the merge. A
live promotion showed the problem: the golden-path pipeline carries a manual
`destroy` job with `allow_failure: false` — deliberately, so a refused destroy
cannot leave the pipeline green — and GitLab reports such a pipeline as
`manual` (blocked) forever, never `success`. The deploy job had succeeded, the
chart was applied, and the finalizer stayed parked; meanwhile the Kong Ingress
Controller could not create the code-owned plugin next to the still-present
experimental one (409, one plugin per type per route) and stopped syncing the
whole dataplane until an operator deleted the experiment by hand.

The primary signal is now the GitLab **deployments** API: a deployment of the
default branch with `status=success` created at or after `merged_at`
(`GitlabClient.listSuccessfulDeploymentsSince`). A deployment record is exactly
"the deploy job ran and finished", independent of sibling jobs; `created_at`
is when that job started, so a record at/after the merge deployed the merge
commit or a descendant. The pipeline check stays as a fallback for repos whose
deploy job declares no `environment:` and therefore records no deployments.

**Rationale:** pipeline status aggregates every job in the pipeline, so any
blocking manual job (teardown, approvals) makes it a wrong proxy for "was
deployed"; the deployments API is the object GitLab itself maintains for that
question. Residual edge: a manual re-run of an *older* pipeline's deploy job
after the merge also records a deployment — the finalizer then moves to
`applying`, and the existing `applyTimeoutMinutes` restore path (PDR-014)
handles a code-owned plugin that never converges. Prerequisite for services:
the deploy job must declare a GitLab `environment:` (the golden path does).

## PDR-020: Handover — the Experiment Is Removed at Merge and Never Coexists With the Code-Owned Plugin

**Date:** 2026-09
**Status:** Accepted

Invariant: **once the promoted chart is on the default branch, the
experimental plugin must not exist on the route.**

The finalizer used to delete the experiment in `applying` — i.e. *after* CI
had deployed the merged chart. Kong allows one plugin instance per (type,
route), so between that deploy and the next finalizer tick the ingress
controller got a `409` uniqueness violation creating the code-owned plugin;
on a db-backed Kong that failure aborts the whole configuration sync, not
just the one plugin, and the dataplane keeps serving the last good config
until someone deletes the experiment by hand. Observed on a live
gateway as a route returning 504 — the case PDR-019 documents
from the other side, where the finalizer stayed parked because pipeline
status never turned green and so never reached its delete step at all.

What changed:

- `mr-open` → `awaiting-deploy` deletes the experimental plugin **first**,
  then transitions, recording `experimentRemovedAt` beside `mergedAt` and
  `parkedSince`. The delete is idempotent: a crash between it and the
  transition leaves the record in `mr-open`, and the next tick finds nothing
  to delete and transitions anyway. The `closed` → `discarded` branch is
  unchanged — before the merge the experiment legitimately stays live.
- `awaiting-deploy` has no timeout and no restore. A merged-but-never-deployed
  chart simply stays parked: the route runs without the plugin because its
  owner merged the chart that removes it, and the badge says so.
- `applying` no longer deletes anything, and a record that exceeds
  `applyTimeoutMinutes` becomes `failed` — a new terminal state carrying an
  actionable `detail` — instead of restoring the experiment. Restoring after
  the merge is precisely what caused the incident: the recreated plugin
  collides with the code-owned one on the controller's next sync.
- `failed-restored` remains in the state enums so stored records keep
  parsing, but nothing produces it any more.

Amendment to PDR-016: `detail` crosses the API boundary on **both** failure
states (`failed` and the legacy `failed-restored`), not only the latter.

Amendment to PDR-019: the residual edge in its last paragraph — a manual
re-run of an older pipeline's deploy job records a deployment, so the record
advances to `applying` before the merge is really out — now ends in `failed`
rather than in a restore.

**Residual race:** a deploy that lands before the finalizer has seen the
merge still collides for at most one tick, and self-heals as soon as that
tick deletes the experiment. Deployments whose pipelines are fast should set
`kong.promotion.reconcileIntervalSeconds: 30` to shrink the window.

**Rationale:** the merge is the earliest moment at which the route's owner
has committed to the code-owned plugin, and it is strictly before anything
can deploy it — so it is the only point where the delete cannot race the
controller. Options considered: keeping restore-after-merge but tagging the
recreated plugin so the controller ignores it (Kong's uniqueness constraint
is on (type, route) regardless of tags, so the collision stands); deleting
the experiment at promote time, before review (leaves the route unprotected
for the entire review window, and every closed MR would have to recreate it);
keeping the restore but gating it on the code-owned plugin being absent
(a check that is racy by construction — the controller can create it a
millisecond later).

## PDR-021: A Terminal Promotion Record Describes a Plugin That No Longer Exists; the Badge Must Not Outlive It

**Date:** 2026-09
**Status:** Accepted

Promotion records are keyed by (instance, route, plugin type), not by Kong
plugin id (PDR-012). A terminal record (`codified`, `failed`) therefore stays
attached to the *type* after the plugin it describes is gone: the code-owned
plugin removed from the chart, or the experiment deleted at merge (PDR-020).
Observed on a live service: after the promoted `rate-limiting` was dropped from a
service's chart, a fresh `rate-limiting` experiment on the same route rendered
as "Codificado · 16h" and lost its Promote button.

Decision: the frontend derives the badge from the record **and** the live
plugin's ownership (PDR-017). When the latest record is terminal and the live
plugin carries the instance `defaultTags`, the record is stale and the plugin
is a plain experiment. Active records (`draft`, `mr-open`, `awaiting-deploy`,
`applying`) still win — a frozen experiment is the plugin itself. Instances
with no `defaultTags` have no way to tell the cases apart and keep the old
behaviour.

Rejected: storing the plugin id on the record (Kong ids change when an
experiment is recreated; the type/route key is what the finalizer needs);
reaping terminal records server-side when the plugin disappears (a
finalizer tick per codified record forever, for a purely visual problem).

Refinement (2026-09-17): the same "terminal record + live ownership"
derivation also decides *editability*, not just staleness. A `codified` record
whose live plugin carries the KIC ownership tag (`managed-by-ingress-controller`)
reads as **code-owned** with `editableInCode`, exactly like a plugin that was
born in the chart or edited via a `code-only` promotion (PDR-024) — the
finalizer only reaches `codified` once such a KIC-owned plugin matches the
snapshot (PDR-020 handover), and the backend's `resolvePromotionMode` accepts
any not-portal-managed, KIC-tagged plugin for edit-in-code without excluding
previously-promoted ones. Keeping the terminal `codified` badge here was the one
code-owned case that offered no second edit and no way back (observed on a
live service: a promoted `rate-limiting` showed "Codified" with no Edit
in code, while a born-in-code `correlation-id` on the same service did). `mode`
is not consulted (optional on 1.4.x records); `failed` stays terminal — a failed
handover needs a human.

## PDR-022: The Promotion Branch Is Reused Only While Its MR Is Open; Otherwise It Is Recreated From the Default Branch

**Date:** 2026-09
**Status:** Accepted

`ensureBranch` treated "branch already exists" as success so a promote retried
after a crash would find its own commit and MR again (PDR-015 idiom). That
rule also reused a branch **nobody was using**: GitLab did not honour
`remove_source_branch` on a merge performed from its UI (2026-09-15), and a
discard closes the MR without touching the branch. The next promotion of the
same type on the same repo committed on top of the stale branch and opened an
MR 12 commits behind the default branch, in conflict (2026-09-16).

Decision: the branch (`kong-promote/<type>`, one per plugin type) is reused
**only when an open MR exists for it** — that is the crash-retry case. In every
other case the promote endpoint deletes it (404 = already gone) and recreates
it from the default branch head before committing. The finalizer deletes the
branch when it discards a closed MR, best-effort, so leftovers are rare rather
than merely harmless. Create-vs-update detection keeps running against the
promotion branch (PDR-015).

Rejected: unique branch names per promotion (`kong-promote/<type>-<ts>`) — the
crash-retry would then have to find its branch through the record, and the
"one open promotion per type" rule would need a second index; rebasing the
stale branch server-side — GitLab has no rebase-branch API outside an MR.

Hardening (cross-vendor review, 2026-09-16): the branch is per type per
*repository*, so a second route of the same repo promoting the same type
would find the other route's open MR and land its commit there. The promote
endpoint therefore refuses (409) when the open MR on the branch does not name
its route (the generated description carries the route id); and every branch
deletion — discard, teardown abort — first checks that no MR is open on the
branch, so a delayed finalizer never deletes a newer promotion's branch.

## PDR-023: An Unregistered Service Is a Teardown; the Finalizer Aborts and Closes the MR

**Date:** 2026-09
**Status:** Accepted

The finalizer aborted an open promotion only when the GitLab project was
archived or deleted. M20 design 01 later re-based the portal teardown on the
lifecycle reconciler: it removes `catalog-info.yaml` from the default branch
and lets discovery drop the entity — the project stays active and unarchived.
In a live acceptance run (item 6), destroy + unregister with an MR open
left the record in `mr-open` and the MR open forever; the experiment was gone
only because the route went with the helm release.

Decision: `getProjectStatus` also reports `unregistered` when
`catalog-info.yaml` is absent from the default branch (the same signal the
reconciler and the template's deploy guard use). Any of archived / gone /
unregistered aborts the promotion: leftover experiment removed, **MR closed
and promotion branch deleted** (best-effort), record `aborted-teardown` with
the reason in `detail`. One extra GitLab read per active record per tick.

Rejected: asking the catalog whether the entity still exists — discovery lags
the file by up to a cycle and the finalizer would abort a promotion whose
service was merely re-scaffolded; the file on the default branch is the
source of truth the whole lifecycle is built on.

Hardening (cross-vendor review, 2026-09-16): GitLab masks "not authorised" as
404, so a project that was readable at promote time answering 404 may be a
token or permission problem rather than a deletion. A 404 on the project only
counts as `gone` after it has persisted for `GONE_CONFIRMATION_MS` (2 min)
across ticks (`projectGoneSince` in the record detail, cleared when the
project is readable again). The `unregistered` signal needs no grace: it is a
confirmed 404 on one file of a project that answered 200 a moment earlier.
Any other GitLab error skips the record for this tick and is logged; it never
triggers cleanup.

## PDR-024: Edit in Code — a `code-only` Promotion Mode With No Experiment in Kong

**Date:** 2026-09
**Status:** Accepted

A code-owned plugin (PDR-017: reconciled onto Kong by an external
controller from the service's chart, not created by the portal) was
read-only — the only path to changing it was editing the chart by hand.
Issue #135 adds "edit in code": the user edits the config in the existing
plugin form, and the backend opens a merge request with the edited config
directly, gated by `kong.promotion.editInCode`.

The `promotions` table gains a nullable `mode` column
(`'experiment' | 'code-only'`, migration `20260916010000_promotions_mode.js`,
defaulting a null/missing value to `'experiment'` so a backend from before
this change keeps reading its own rows unchanged). A `code-only` record's
`config_snapshot` is the *edited* config (`adapter.fromRendered({ config })`
on the client's `config` body field), not the live one — render-check runs
against that snapshot instead of the live plugin's. Every Kong write the
`experiment` mode makes — tagging the plugin (Step 4 of promote), untagging
it on a closed MR, deleting it at merge, restoring it on teardown — is
skipped for `code-only`: none of those things ever happened, because no
experiment was ever created. The finalizer's `isCodeOnly()` guards exactly
those three write sites; `handleApplying`'s convergence check only reads
Kong and needed no change.

**Ownership by `defaultTags`, plus the KIC tag as a second gate.** A plugin
is classified `code-owned` by `resolvePromotableRoutePlugin`'s existing
`defaultTags` derivation (PDR-017) — the same one the frontend's
`derivePromotionBadge` keys its badge on. But a `code-only` promotion is
additionally refused (400) unless the live plugin also carries the Kong
Ingress Controller's `managed-by-ingress-controller` tag (review finding W1,
2026-09-16). The reason is convergence: `handleApplying` only ever recognizes
the merged chart as applied on a plugin carrying that tag, so "not
portal-managed" — which also matches a plugin created straight through the
Admin API — is too wide a gate; accepting one of those would open a merge
request the finalizer could never close, stranding the record in `failed`.
Corollary: an instance with no `defaultTags` configured has no ownership
signal at all (PDR-017), so `editInCode` can never fire there. Accepted
edge (v1): the frontend still offers "Edit in code" from the `defaultTags`
signal alone, so a plugin that is code-owned but *not* KIC-managed shows the
button and is then refused with an actionable 400 — a guard rail, not a
silent failure; plumbing the KIC signal to the card is deferred.

Refinement (2026-09-17, see PDR-021's Refinement): the deferred plumbing
above shipped — the frontend no longer relies on the `defaultTags` signal
alone. `derivePromotionBadge` computes `editableInCode` from the plugin's
own tags (`promotionBadge.ts`), and `PluginCard` gates the "Edit in code"
button on that flag (`PluginCard.tsx`'s `showEditInCode`), so a
code-owned-but-not-KIC-managed plugin no longer shows the button at all; the
400 above is now defense-in-depth rather than the frontend's normal path.

**How the edit reaches the chart (review finding B1, 2026-09-16).** The
`experiment` mode authors the plugin's chart file itself, so it emits both a
`values.yaml` merge and a whole-file `create` of the template. In `code-only`
mode that template already exists and belongs to the service team — richer
than the adapter's (guard blocks, labels, a different `metadata.name`,
hardcoded keys the adapter doesn't model). Rewriting it would silently drop
all of that, and if the chart declared the plugin under another filename the
`create` would add a *second* manifest of the type. So `code-only` drops
every `op:'create'` edit and touches only `values.yaml`, then lets the
existing render-check decide: if the team's template routes the edited field
through values, the render reproduces the edited config and the MR is a
values-only diff; if it hardcodes the field, the render can't reproduce it
and the promote is refused (409, "the chart does not expose … as an editable
value"). `renderCheck` also refuses (409) when the rendered chart declares
more than one manifest of the type, since it cannot tell which one an edit
would change.

**Editing a field the adapter can't carry is refused up front (review
finding F2, 2026-09-16).** An adapter only reproduces the fields its
`fromRendered` normalizes — rate-limiting routes only `minute`, so a change
to `policy` (fixed in the template) would be dropped from the generated
`values.yaml`, and because the render-check compares that same normalized
view it would not notice, letting the promotion finish `codified` without the
user's edit. This is caught only for a field the adapter models but the chart
hardcodes (correlation-id's `generator`); a field the adapter doesn't model
at all slips through. So both promote and preview now reject a `code-only`
edit that changes any live field outside `fromRendered`'s own output keys —
those keys are the single source of truth for what the adapter can carry, so
the check never drifts from `toChartEdits`. Only fields present in the live
Kong config count, since the portal form seeds schema defaults Kong may omit.

**A `code-only` request never resumes an active record.** The `experiment`
flow resumes an in-flight draft by (instance, route, plugin type) so a
retried promote doesn't open a second MR (PDR-012). Resuming for
`code-only` would either take the Step-4 branch of whatever mode the
stale record was actually in, or silently promote a snapshot from a
previous edit instead of the config the user just submitted. An active
record of *either* mode for the same route/type is therefore always a 409
for a `code-only` request, with the MR link when one exists — the same
freeze wording `assertNotFrozen` already uses elsewhere. `experiment`
promotes keep the pre-existing resume behaviour unchanged.

**Promote refuses a no-op edit (409); preview stays permissive.** An edited
config that normalizes identically to the live config has nothing to
promote — promote 409s before writing a draft. Preview's job is to show
the generated YAML for whatever the user typed, including a config that
happens to match live, so it runs the equivalence render-check but skips
the no-op comparison (PDR-016 precedent: promote and preview already differ
on status for the same renderCheck mismatch, 409 vs. 400).

**MR title/description/commit message name the mode.** A `code-only` MR
says it edits an already code-owned plugin directly and that there is no
experiment to remove — the reviewer reading the MR shouldn't have to infer
that from the diff alone.

Rejected: keying the mode off the KIC tag instead of `defaultTags` (drifts
from what the frontend can see, per above); recreating a shadow experiment
in Kong for `code-only` so the existing finalizer logic needs no `mode`
branch (defeats the point — the plugin already exists and works, tagging
and possibly clashing with it serves no purpose); letting `code-only`
resume an active record like `experiment` does (silently promotes a stale
edit, per above).

## PDR-025: Hardening the Promote Path Against Concurrency and Orphaned Drafts

**Date:** 2026-09-17
**Status:** Accepted

Three pre-existing defects in the promote / edit-in-code path, surfaced by a
cross-vendor review, are fixed together (1.5.2):

- **F4 — one active promotion per route is now enforced by the database.** The
  endpoint's guard was a check-then-insert (`getActiveByRoute`, then
  `upsertDraft`) with no lock, and the `idempotency_key` unique never collided on
  a real race because that key is a fresh `randomUUID()` per call — so two
  concurrent promotes for the same `(instance, route_id, plugin_type)` both
  inserted an "active" row. A partial unique index (`WHERE state IN <active
  states>`, migration `20260917120000`) makes the second insert fail;
  `upsertDraft` catches it and raises `ActivePromotionExistsError`, which the
  endpoint resolves per mode — an experiment resumes the winner, a code-only edit
  gets the same 409 as an already-open promotion.
- **F5 — a render-check failure no longer strands the draft.** The draft is
  persisted before the equivalence check; a mismatch is deterministic (it never
  converges), so the record is now moved to terminal `failed` (with the diff in
  `detail`) instead of being left `draft`. A `draft` is active, so leaving it
  would freeze every future code-only promote of that route+plugin-type forever.
  `failed` over `discarded`: it keeps the record legible and, for `code-only`,
  still reads as code-owned + editable (PDR-021).
- **F3 — the render check and the promotion branch are cut from one pinned SHA.**
  Both previously resolved the default-branch *name* independently; a merge
  landing in between could base the branch on a tree the render check never
  verified. `resolveRefSha` pins the commit once and both reuse it.

Dialect note: migration `20260917120000` is the first in this package to use raw
SQL. A partial unique index is supported by PostgreSQL (prod) and SQLite >= 3.8.0
(tests: backend-test-utils `SQLITE_3`) — the only two dialects this plugin
targets; a future MySQL target would need a dialect branch. The migration also
defensively terminalizes any pre-existing duplicate active rows so the index can
be created.

Rejected: an advisory lock or SERIALIZABLE transaction for F4 (Postgres-only,
diverges from the SQLite test path); deriving `idempotency_key` from the tuple
(breaks re-promotion after a terminal state — the key must stay per-attempt).

Known follow-up (not fixed here): the finalizer's `handleDraft` hardcodes
`kong-promote/${plugin_type}` instead of calling `promotionBranch()` — if the
branch convention ever changes, the orphan probe silently stops finding MRs.

## PDR-026: Two Write Paths for Kong — Direct Admin API and Declarative Export, With No Default

Moved from ADR-0005 of the plugins program (2026-09-17); that record is retired.

**Date:** 2026-09-17

The plugin lets a developer manage Kong from the portal: create routes and enable or
disable Kong plugins on a service. The direct path calls Kong's Admin API and requires
a database-backed gateway. A declarative path is needed for deployments whose
configuration is generated from files or Kubernetes resources kept in Git, because
direct writes can fail or be overwritten by reconciliation.

Evidence considered before deciding included Kong Ingress Controller ownership tags,
decK `select_tags`, and Kong's federated-configuration guidance. Those mechanisms
preserve entities outside the automation's selected tag set and support coexistence
between writers.

**Decision:**

1. The plugin supports two write paths: direct writes to Kong's Admin API (immediate,
   for database-backed gateways) and export of the same change as declarative
   artifacts (Kubernetes resources or configuration files) for Git-managed gateways.
2. The plugin ships no default and enforces neither path. Documentation describes both,
   with their requirements and trade-offs, and the team deploying the portal chooses
   the path for its context.
3. Every entity created through the Admin API carries a distinctive configurable tag,
   such as `devportal-managed`, so automation scoped by its own tags leaves those
   entities alone.
4. The `kong-tools` workspace documents the deployment choices in
   `docs/applying-changes-to-kong.md` for readers without prior Kong context.

**Rationale:** The direct path preserves immediate feedback for database-backed
gateways, while the declarative path preserves Git as the source of truth for
Git-managed gateways. A cooperative tag convention is the mechanism Kong's tooling
uses to let independently managed entities coexist.

**Consequences:**

- **Positive:** one plugin serves both operating models; an experiment-then-promote
  workflow is possible; no deployment is forced to change its configuration model.
- **Negative / trade-offs:** tag scoping is cooperative rather than enforced by Kong;
  a misconfigured automation can still remove portal-created entities; supporting two
  paths costs more documentation and, when export lands, more code.
- **Follow-ups:** maintain the deployment blueprint, design declarative export, and
  define name-collision handling between portal-created and Git-managed entities.

**Alternatives considered:**

- **Opinionated default:** rejected because the deployer knows the operating context;
  the plugin documents and the deployer chooses.
- **Admin API only:** rejected because it excludes database-less gateways behind an
  ingress controller.
- **Declarative export only:** rejected because it loses the immediate feedback that
  makes the portal useful as an experimentation surface and excludes database-backed
  gateways.

## PDR-027: Delete in Code — a `delete` Promotion Mode That Removes a Code-Owned Plugin via MR

**Date:** 2026-09-17
**Status:** Accepted

"Remove from code" (issue #3) is the photographic negative of Promote to Code:
for an already code-owned (KIC-managed) route plugin, the portal opens an MR that
**removes the plugin's generated chart template and its generated values entry**,
and the finalizer confirms the plugin has disappeared from the gateway once the
merge deploys. It is a third
`PromotionMode`, `delete`, alongside `experiment` and `code-only` (PDR-024).

Decisions:

- **The removal deletes the whole generated template file and removes the
  adapter-owned `values.yaml` entry.** The template is deleted so its
  unguarded config fields cannot render a broken `KongPlugin`; the nested value
  is removed as well because the golden chart derives its
  `konghq.com/plugins` Ingress annotation from that key, and leaving it would
  retain a dangling attachment. `FileEdit` has a `{ op: 'delete-key' }` YAML
  edit for the nested value and a `{ op: 'delete' }` edit plus the GitLab
  file-delete action for the template. `renderCheck` gains an `expectAbsent`
  mode whose success is the plugin type and its generated attachment both no
  longer rendering (the inverse polarity of the promote check).
- **Safety proof before deletion (extends PDR-024's B1 rule).** PDR-024
  established that the pipeline never rewrites a team-authored chart file. A delete
  removes exactly such a file, so it first proves the repo's template is still the
  adapter's own generated form (`adapter.expectedTemplate()` byte-compare) and
  **refuses (400) a hand-modified template** — the operator removes it in the repo
  themselves. This is the one place a delete could destroy unrelated work, and it
  is gated by the same proof the render check embodies everywhere else.
- **Reuses states and the promote branch — no migration.** `mode` is an
  unconstrained nullable column (PDR-025 DB note), so `delete` is a one-line
  type addition. The flow reuses `draft → mr-open → awaiting-deploy → applying →
  codified`, where `codified` means "removal converged (plugin absent)", and the
  same `kong-promote/<type>` branch (the active-per-route index keeps a delete and
  a promote of the same type+route from ever being in flight together). A new
  *active* state would have required a new migration (the partial unique index
  bakes in the active-state list), for no behavioural gain.
- **Finalizer inverts convergence for `delete`.** `handleApplying` codifies when
  every plugin of the deleted type has *disappeared* (vs. a KIC-owned plugin
  that exists-and-matches for a promote), and times out to `failed` if any is
  still present after the deploy. The Kong
  write sites (tag / untag / delete-at-merge) are guarded by `isExperimentMode`
  now, so both `code-only` and `delete` skip them — a delete has no experiment.
- **A finished/failed delete keeps the plugin code-owned in the UI.**
  `derivePromotionBadge` maps a terminal `delete` record to `code-owned` (like
  `code-only`), so a *failed* removal leaves the still-present plugin read-only
  and retryable rather than mis-painting it as a portal-managed experiment. A
  successful removal deletes the plugin from the route, so no card renders for it.
- **GitLab only.** The plugin has no GitHub client (PDR-006 deferred it and it was
  never built), so — like the existing Promote to Code — delete-in-code opens a
  GitLab MR only. A GitHub/PR provider is separate, orthogonal work (a provider
  abstraction over the two hardcoded GitLab call sites), not part of this change.

Gating: delete-in-code requires `kong.promotion.editInCode` on, ownership
code-owned, and the `managed-by-ingress-controller` tag — the same target set as
edit-in-code, for the same reason (the finalizer only observes convergence on a
KIC-managed plugin). A portal-managed (experimental) plugin is refused (400)
here; it retains the toggle, Edit, and Promote actions.

Rejected: leaving the generated `values.yaml` key behind (the chart's Ingress
template still turns it into a `konghq.com/plugins` attachment); a distinct
`kong-demote/<type>` branch (would make the `handleDraft` hardcode from PDR-025
diverge for real, with no benefit given the active-per-route index).

## PDR-028: A Route Kong No Longer Has Ends Its Promotion as Failed Once the 404 Persists; Other Kong Errors Keep Retrying

**Date:** 2026-11-23
**Status:** Proposed. Awaits the owner's acceptance.

A promotion can stay open after its route is gone from Kong. The cause is inferred,
not proven: the route was most likely removed when its app and repository were
deleted while the promotion's merge request was open. A live portal
logged the same 404 for one such promotion on every reconcile tick, with no end.

Decision:

- **A 404 on the route's plugin list ends the record once it has persisted for the
  confirmation window.** The window is `GONE_CONFIRMATION_MS` (2 minutes), the one a
  project 404 waits out (PDR-023). The first 404 stamps `routeGoneSince` in `detail`
  and the record stays active. A 404 still present past the window ends the record
  (once the route-list check below passes), with the reason in `detail`, and the finalizer
  stops reconciling it. A 2xx on the route clears the stamp, so the next 404 starts a
  new window. The end state is `aborted-teardown` when the project is gone, archived or
  unregistered, and `failed` otherwise. `failed` already means "a person decides"
  (PDR-021), so the frontend badge needs no change.
- **Before a persisted 404 ends the record, the Kong instance must list its routes.**
  Past the window, and only then, the finalizer reads one route from the route list
  (`GET /routes?size=1`) through the same client, so with the workspace prefix when one
  is configured. The list replaces the Admin API root (`GET /`), because Kong Enterprise
  may not answer its root under a workspace prefix. The list reads the scope the route
  lookup uses, so a workspace that does not exist on the instance keeps the record
  instead of ending it. Only a 2xx
  ends the record. Any other outcome (a 404 or 5xx on the list, no connection,
  or a body that is not JSON) keeps the record active with no terminal transition, keeps
  the stamp, logs one warning that the instance did not list its routes, and reads the
  list again on the next tick. The read adds one client method, `checkRoutesReadable`,
  and no error type.
- **In the teardown path, a missing route has no experiment to remove.** Once the 404
  has persisted and the instance has listed its routes, the teardown still closes the MR and deletes
  the promotion branch when no other MR is open on it (PDR-022), and the record ends as
  `aborted-teardown` (PDR-023), with one warning that names the route. Before that, the
  teardown waits: it neither closes the MR nor ends the record, and it keeps waiting
  while the instance does not list its routes.
- **Only the route's plugin list raises this.** A 404 when deleting or editing one
  plugin is a race (the plugin was removed between the read and the write), and the
  next tick converges on it, so it keeps the retry. So does every other error, such
  as a 500.
- The Kong client throws a `KongApiError` that carries the HTTP status as
  `kongStatus`. The message is unchanged.
- The record is decoded once per tick, and a stamp cleared by a 2xx is cleared on
  that same object, so a handover written later in the tick does not put it back.
  The same defect existed for `projectGoneSince`: a project stamp cleared earlier in
  a tick was written back by the handover to `awaiting-deploy`, so a later project
  404 looked old and ended the record at once. The handover now carries the cleared
  value, with a test.

Rejected:

- **Retry with a cap or backoff.** A cap or backoff hides the problem without giving
  a person anything to act on; the record needs a decision either way.
- **Match every Kong 404.** A plugin removed between the read and the delete would
  end a promotion that converges on the next tick.
- **A new terminal state.** `failed` already has a badge and a detail path. A new
  state would need a type change and a badge for no behavioral gain.
- **End on the first 404.** A wrong Kong base URL or workspace answers 404 for every
  route, so every promotion on that instance that reads its route (a merged or closed
  MR, `applying`, a teardown) would end on the first tick, and each teardown would
  close its MR. The window is there for that case.
- **End on a persisted 404 alone.** The window cannot tell a route that is gone from a
  misconfiguration that answers 404 for every route for longer than the window. The
  route-list read separates them when the wrong address, or a workspace that does not
  exist on the instance, does not list its routes.

Residual risk, for the owner to accept: the list read shows that some server answers 2xx
for the route list at the instance's address and workspace, not that it is the Kong that
holds this route. A route 404 that persists while the list answers still ends each
promotion on that instance that reads the route (an MR that is merged or closed, a
promotion in `applying`, or one being torn down). A base URL or workspace that reaches
another live server, or another existing workspace on the same Kong, gives that
combination: the list answers and the route is missing. The window requires the 404 to
last; it does not prevent that. A stamp can also go stale on a path that stops reading
the route: a closed MR that is reopened makes no route read, so the next 404 after the
reopen is judged against the old stamp and ends at once if the list answers. The same
happens when a teardown signal reverts inside the window (the project is unarchived,
`catalog-info.yaml` comes back, or the project is readable again): the record returns to
`mr-open` or `awaiting-deploy`, which read no route, and the `awaiting-deploy` to
`applying` handover carries the stamp, so the first 404 in `applying` ends at once if the
list answers. Add a clear on those paths if that is ever observed.

The worst case of a false 404 is at merge, and it now needs a route list that answers too.
With a merged MR in experiment mode the finalizer reads the route before it removes the
experiment, so a route 404 that outlasts the window while the list answers ends the
record as `failed` with the experiment still on the route, and nothing revisits it.
When the merged chart deploys, the Kong Ingress Controller then cannot create the
code-owned plugin (PDR-020). In a teardown, the same case ends the record as
`aborted-teardown` with a detail that says no experiment was left, which is untrue in
that case. Both need a person: remove the experiment by hand and check which server
answers at the instance's base URL and workspace. While the list does not answer, the
record stays active and the next tick asks again, so a base URL or workspace that is
fixed later lets the record carry on without a manual end.

Known gap: a closed (unmerged) MR whose route is gone ends `failed` and keeps its
promotion branch, because the untag that precedes the branch delete cannot run.

## PDR-029: A Missing `catalog-info.yaml` Is a Teardown Only When the File Was There at Promote Time

**Date:** 2026-12-29
**Status:** Proposed. Awaits the owner's acceptance.

Amendment to PDR-023. That record reads an absent `catalog-info.yaml` at the root of the
default branch as "the service was unregistered". A repository may never have had the file
there: a monorepo keeps one per component, and Backstage accepts any file name and location.
For such a repository the absence says nothing about the service, and the abort removes a live
plugin, closes the merge request and deletes its branch.

Decision:

- **Promote and demote record the signal's starting point.** Both read whether
  `catalog-info.yaml` exists at the pinned base commit and store `catalogInfoAtRoot` in the
  record's `detail`. One extra GitLab read per promotion.
- **`unregistered` needs `catalogInfoAtRoot: true`.** Only then does the finalizer look for the
  file. Its absence is then a file that was removed, which is what PDR-023 describes, and the
  teardown runs as before.
- **`false`, or no value, is an unknown state, and nothing is removed.** Records opened before
  this decision have no value.
- `archived` and `gone` do not change: both are answers about the project itself.

Consequences: a service unregistered while its promotion is open is no longer noticed when the
repository keeps its catalog file elsewhere, when GitLab did not answer about the file as the
promotion was opened, or when the record is older than this decision. The
record stays active, and a person closes the merge request, which ends it as `discarded`, or as
`failed` when the route is gone too (PDR-028).

Rejected:

- **Keep the old rule for records without the value.** They are the records whose starting point
  nobody read, so the abort would still act on an unknown state.
- **Derive the file's path from the entity's `managed-by-location`.** It makes the signal work for
  more repositories, but the location can be a branch, a glob or another repository. Without the
  file at the root nothing is removed, which is safe on its own.

Residual risk: a repository that had the file at its root and moves it elsewhere while a promotion
is open still ends that promotion as a teardown.

## PDR-030: Promoting an Experiment Requires a Chart That Attaches the Plugin

**Date:** 2026-12-29
**Status:** Proposed. Awaits the owner's acceptance.

Amendment to PDR-013. That record keeps the `konghq.com/plugins` annotation out of the edits and
out of the render check, because the golden-path Ingress composes it. A chart without that idiom
renders the same `KongPlugin`, so the check passes, but nothing attaches it: after the merge the
experiment is gone (PDR-020) and the route runs without the plugin until the record ends as `failed`.

Decision:

- **The annotation is still not an edit.** The render check now reads it: for an experiment, once
  the config matches, the rendered chart must hold an attachment. That is an entry in a
  `konghq.com/plugins` annotation, or an `ExtensionRef` filter of an `HTTPRoute` that names a
  `KongPlugin`.
- **The name only has to end in `-<plugin type>`.** The check renders with a placeholder release
  name, and a chart may build the attached name from another value, such as a component id.
- **`kong.promotion.requireAttachment: false` turns it off**, for a chart that is attached from
  outside, or whose Ingress renders only with values from the deploy. The refusal names the setting.
- An edit in code and a delete in code are not checked: their plugin is already on the route.

Rejected: comparing the exact name (it refuses charts that work today, see above); adding the
annotation as an edit (an Ingress template is authored by the service team, PDR-013 and PDR-024).

Residual risk: an annotation on a `Service` passes and yields a plugin scoped to the service, which
the finalizer does not find on the route.
