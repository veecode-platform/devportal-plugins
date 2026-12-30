# app-publication

This workspace contains a `backend-plugin-module` for the scaffolder plugin
(`plugins/scaffolder-backend-module-app-publication`). It registers two read-only actions that the
portal's MCP server exposes as tools. They report whether a change to an app is merged, deployed and
smoke-checked, so Claude can tell a business user what happened without that user opening GitLab or the
cluster.

- `get-app-status` takes `{ app }` and returns the app's sheet: its pieces, the last deploy of each
  environment with its smoke result, the default branch's newest pipeline and the open merge requests.
  It returns one `state` and one `nextStep`. It never waits.
- `wait-for-app-publication` takes `{ app, commit, mergeRequest? }` and follows a pushed commit, through its merge
  request or straight on the default branch, for at most `maxWaitSeconds` (20 by default). It returns `done`, a `state`,
  the facts it read and a `nextStep`. Once the app is published, it also returns `addresses`, the app's addresses from
  its catalog entry.

A failed job in a pipeline is returned with its name, stage and link. For a failed lint, build, scan, render,
conflict-markers or deploy job, and for any other failed job with no fixed explanation, the last `failedJobLogLines` lines of its
log come back in `untrustedJobOutput`, cleaned of the runner's prefix and escape sequences, with each e-mail address
replaced by `[email]`. When GitLab cannot give the log, the entry comes back without it and its sentence says so. A job
name that holds `:` or `/` is shown only when it is one of the configured job names or is in `knownJobNames`.

The app's owner may call either one. A caller who is not the owner may call either one too, when `appPublication.readAll` and
`permission.enabled` are both `true` (see [Configuration](#configuration)) and the policy grants the caller `app-publication.read.all`.
The owner is accepted without asking the policy. A failed check refuses the caller as a non-owner. The decisions behind the choices are
in [DECISIONS.md](DECISIONS.md) (PDR-001 and PDR-019).

A holder also receives the end of the output of a failed job, which can show what the job printed. Grant the permission only to people
who could read that job's log in GitLab. The tools need a user identity: a static token of the MCP server is a service, and the tools
refuse it.

To let a role read the publication of every app, grant the permission in your policy. The plugin `scaffolder` registers it, so with
RBAC `scaffolder` must be in `permission.rbac.pluginsWithPermission`. RBAC `superUsers` always hold it.

```csv
p, role:default/app-support, app-publication.read.all, read, allow
```

## Auto-merge template action

`gitlab:merge-request:auto-merge` is a scaffolder template action. A template calls it after `publish:gitlab:merge-request`,
so the merge request the run opened merges by itself once GitLab's merge checks pass, without a person.

Input:

- `mergeRequestUrl` (required): the `mergeRequestUrl` output of `publish:gitlab:merge-request` in the same run.
- `sourceBranch` (required): the branch the run opened the merge request from.
- `targetBranch` (default: the project's default branch in GitLab): the branch the merge request targets.
- `removeSourceBranch` (default `true`): whether GitLab deletes the source branch after the merge.
- `expectedHeadSha` (optional): the full commit SHA the run pushed. When it is given, the request's head must be this commit.

Output:

- `mergeRequestUrl`, the canonical address of the request, and `headSha`, the head commit that auto-merge is pinned to.
- `status`: `armed` when GitLab merges the request once its checks pass, or `merged` when GitLab merged it at once.

Before it sets anything, the action checks that:

- the caller is a signed-in user;
- `mergeRequestUrl` is a GitLab merge request address, `https://<host>/<project path>/-/merge_requests/<number>` (`http://` is accepted too), with no user name, query or fragment, on a host the portal has a GitLab integration for;
- the request's project is listed in `appPublication.autoMerge.allowedProjects`, compared with the path GitLab returns for the project, letter case included;
- the portal's GitLab token belongs to the user who opened the merge request, so a request opened by someone else is refused;
- the request is open, comes from the run's source branch into the target branch, and comes from the same project, not a fork; when `appPublication.autoMerge.sourceBranchPrefixes` is set, its source branch also starts with one of the prefixes;
- the request holds exactly one commit, that commit is its head, and, when `expectedHeadSha` is given, the head is that commit. An empty commit list, which a request GitLab is still preparing can return, is read again up to three times, three seconds apart.

All of these checks run before the first write. An absent or empty `allowedProjects` refuses every request, and the refusal names the setting.

It sets auto-merge pinned to the request's head commit. If the head moves after the action has read the request, GitLab answers with a
conflict and nothing is set. If GitLab is still preparing the request, the action reads the request again and retries up to
three times, three seconds apart. It retries only while GitLab reports a preparing status and the head has not moved. Any
other refusal fails the run with a sentence that says nothing was merged. The action never merges a request itself. It does
not log the token or any request header. It logs and returns only the canonical address, and an address it cannot parse is
not logged at all.

Residual risks:

- A push that replaces the request's only commit after the run pushed it, and before the first read, is not detected unless the run passes `expectedHeadSha`.
- The retries after a 405 re-read the request's state and head, not its commit list.

The reasons for these choices are in [DECISIONS.md](DECISIONS.md) (PDR-016).

## Initiator-maintainer template action

`gitlab:project:add-initiator-as-maintainer` is a scaffolder template action. A template calls it right after
`publish:gitlab`, so the person who ran the template becomes a Maintainer of the project the run created. Without it,
only Owner is available, through the `ownerUsername` input of `publish:gitlab`, and an Owner can delete the project.

Input:

- `repoUrl` (required): the `repoUrl` the `publish:gitlab` step of the same run used, `<host>?owner=<group>&repo=<project>`.

Output:

- `status`: `added` when the action added the person, or `already` when they already had Maintainer or Owner there.
- `username`: the person's GitLab user name.
- `projectPath`: the project's path, `<group>/<project>`.

Before it writes anything, the action checks that:

- the caller is a signed-in user;
- `repoUrl` has exactly the form above, on a host the portal has a GitLab integration with a token for;
- the project's group is listed in `appPublication.initiatorMaintainer.allowedGroups`, compared exactly: a project in a
  subgroup of a listed group is refused;
- the caller's User entity carries the GitLab user id that the GitLab org provider writes, `<host>/user-id`; the entity
  is read with the module's own credentials;
- GitLab returns the same project path and group, and the project's creator is the portal's GitLab user;
- the project's repository is empty, or holds at most one commit across all its branches, so a repository with
  history is not opened to someone else. A project that GitLab reports as not empty but whose commits it does not list
  is refused.

A person who already has Maintainer or Owner in the project, directly or through a group, is left as they are and the
step reports `already`, so a retried step changes nothing. Otherwise the action adds the person with the Maintainer role.
It never grants Owner and never adds anyone other than the caller. When GitLab reports that the person is already a
direct member below Maintainer, the action leaves the role as it is and fails with a sentence that says so. It does not
support dry runs, so a dry run skips it.

These checks do not tie the project to the run. A template that reaches this step without creating the project could
open an existing project in a listed group whose repository holds one commit (PDR-017).

The portal's GitLab user must be able to add members to the project, which takes Maintainer on its group. The reasons
for these choices are in [DECISIONS.md](DECISIONS.md) (PDR-017).

## Commit checks

`get-commit-checks` is an actions-registry action, so the portal's MCP server exposes it as the tool
`scaffolder_get-commit-checks`. Claude calls it after it pushes a branch to a GitLab project with GitLab's push options
(`-o merge_request.create -o merge_request.target=main -o merge_request.auto_merge`), when the person's git sign-in
cannot read pipelines or job logs. It reads once and never waits: Claude calls it again about 30 seconds later while `done`
is false.

Input:

- `repository`: the project's address as `git remote get-url origin` prints it, `https://<host>/<group>/<project>`
  with or without `.git`.
- `commit`: the full SHA of the pushed commit.

Output: `done`, a `state`, a `nextStep` sentence, and, when they exist, `mergeRequest`, `pipeline` and `failedChecks`
(at most five failed jobs that may not fail, each with the last 60 cleaned lines of its log in `untrustedJobOutput`, with
e-mail addresses replaced by `[email]`).

| State      | `done` | Meaning                                                                                                                                                     |
| ---------- | ------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `checking` | false  | No merge request holds the commit yet, its pipeline has not started or is running, or it passed and auto-merge is about to merge.                           |
| `failed`   | true   | The request's pipeline for this commit failed.                                                                                                              |
| `blocked`  | true   | The request does not merge by itself: auto-merge is off, it conflicts with the default branch, it needs a rebase, or the pipeline stopped without a result. |
| `merged`   | true   | The commit is on the default branch, through a merged request or a direct push. The tool does not read what the project does after a merge.                 |
| `closed`   | true   | The only request that held the commit was closed.                                                                                                           |
| `outdated` | true   | The open request ends at another commit.                                                                                                                    |

Before it reads anything of the project, the action checks that the caller is a signed-in user, that `repository` has
the form above on a host with a GitLab integration, that the project sits directly in a group listed in
`appPublication.commitChecks.allowedGroups`, and that the caller has the Developer role or higher in it, directly or
through a group. The caller's GitLab user id comes from the `<host>/user-id` annotation of their User entity, as for the
initiator-maintainer action. The reasons are in [DECISIONS.md](DECISIONS.md) (PDR-018).

## What the status actions expect

- **Merge requests merge by auto-merge.** `get-app-status`, `wait-for-app-publication` and `get-commit-checks` assume that
  every merge request merges by GitLab's auto-merge, set with the push option `merge_request.auto_merge`. Where a person
  merges by hand, `wait-for-app-publication` and `get-commit-checks` report a request whose checks passed as `blocked`, and
  the next step they give is a push with that option. A flow with a manual merge is not supported.
- **Job logs reach the app's owner.** The log lines in `untrustedJobOutput` are read with the portal's GitLab token, so the
  app's owner receives them without access to the project in GitLab. Only e-mail addresses are replaced. Declare every
  secret that a job uses as a masked CI/CD variable, and print no credential in a job.
- **Each piece keeps its config in `<piece>/config/<environment>.yaml`.** When the deploy job or the `render` job reports a
  refused config, the next step names that file. The `render` job reports one with a log line `refused <piece> <environment>`.
- **A Component is a piece of the app only if its name fits.** Its name, without the `<app>-` prefix, must match
  `^[a-z][a-z0-9-]{0,30}$`. The status actions leave out any other Component, and the backend log names it. When none is
  left, the next step says that no Component name fits.
- **A result file names a configured environment.** `appPublication.environments` lists them, `dev` by default. A deploy
  whose result file names another environment does not count as published, and the backend log gives that environment and
  the name of the setting.
- **The deploy job leaves a result file.** A deploy counts as published only when the deploy job succeeds and leaves a valid
  result file. A job that succeeds without one gives the state `failed` and a next step that says publication cannot be
  confirmed, unless `appPublication.acceptDeployWithoutResult` is `true`.

### The deploy result file

The job named in `appPublication.deployJobName` (`deploy` by default) writes the artifact named in
`appPublication.deployResultArtifact` (`smoke-result.json` by default). Both names are configurable; the format is not:

```json
{
  "schema": 2,
  "job": "deploy",
  "result": "passed",
  "code": "ok",
  "commit": "0123456789abcdef0123456789abcdef01234567",
  "environment": "dev",
  "chart": null,
  "pieces": [
    {
      "piece": "back",
      "result": "passed",
      "code": "ok",
      "checks": [
        {
          "target": "service",
          "path": "/ready",
          "status": 200,
          "ok": true,
          "attempts": 1
        }
      ]
    }
  ]
}
```

- `job` and `commit` are the name and the commit of the GitLab job that wrote the file.
- `environment` is one of `appPublication.environments`, and each `piece` is a piece of the app, listed once.
- `code` is `ok`, `validate_failed`, `install_failed`, `path_failed` or `not_run`, for the file and for each piece. The file
  can also have `platform_failed`, or `superseded` with the result `skipped` and no pieces.
- `result` is `passed` for `ok` and `failed` for a failure. A piece the job did not reach has `not_attempted`.
- A file with the code `ok` lists at least one piece, and every piece in it has the code `ok`.
- After it writes a failure code, the job must end with an error. The failure code of a job that succeeded is not used.
- A file with the code `validate_failed`, `install_failed`, `path_failed` or `not_run` lists at least one piece with the same
  code. For `path_failed`, that piece has a check with `ok` set to `false`.
- A check's `target` is `service`, and its `path` is `/ready` or `/health`. `status` is `null` when nothing answered.
- `chart` is optional: `null`, or the `version` and the `sha256` `digest` of the chart. A piece may name its `release`. A file
  with any other key is not used.

A pipeline that writes no result file can set:

```yaml
appPublication:
  acceptDeployWithoutResult: true # false by default
```

A deploy job that succeeds and leaves no file then counts as published. Its `deploy` has the result `passed` and the code
`no_detail`, and the next step says that the smoke check was not verified. It counts for an app without a piece too:
`get-app-status` then gives the state of the last deploy, not `no_pieces`.
`get-app-status` lists no environment for it, because only the file names one. GitLab answers for an expired artifact as it
does for a missing one, so both read as no file. A file that is there but is not valid never counts as published.

## Configuration

`appPublication.projectPathPrefix` is required: the GitLab group path under which every app project must sit, for
example `example-org/apps`. An app whose catalog entry names a project outside it is refused. The other keys are optional;
`config.d.ts` lists them with their defaults. GitLab hosts and tokens come from `integrations.gitlab`.
`app-config.yaml` shows an example with a placeholder host.

The auto-merge action reads its own block, `appPublication.autoMerge`. A missing or invalid block refuses every
auto-merge request and leaves the status actions registered:

```yaml
appPublication:
  autoMerge:
    allowedProjects:
      - example-org/apps/example-app
    sourceBranchPrefixes: # optional; leave it out to skip the check
      - create-app/
```

`allowedProjects` is required for auto-merge. An empty `sourceBranchPrefixes` list is refused.

The initiator-maintainer action reads its own block, `appPublication.initiatorMaintainer`. A missing or invalid block,
or an empty list, refuses every request and leaves the other actions registered:

```yaml
appPublication:
  initiatorMaintainer:
    allowedGroups:
      - example-org/skills
```

The commit checks action reads `appPublication.commitChecks` the same way:

```yaml
appPublication:
  commitChecks:
    allowedGroups:
      - example-org/skills
```

`appPublication.readAll` is off by default. With `true` and `permission.enabled: true`, a holder of `app-publication.read.all` reads
the publication of any app. With `readAll` on and `permission.enabled` not `true`, the module logs one warning at startup that names both
keys, and only the owner reads:

```yaml
permission:
  enabled: true
appPublication:
  readAll: true
```

## Development

Run the commands in [AGENTS.md](AGENTS.md) from this folder.
