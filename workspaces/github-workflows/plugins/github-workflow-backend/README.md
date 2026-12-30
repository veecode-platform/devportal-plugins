# GitHub Workflows Backend Plugin

This backend plugin provides secure GitHub workflows API endpoints for Backstage, moving GitHub API interactions from the frontend to the backend for better security, CORS handling, and potential caching.

> 💡 **Frontend Plugin**: This backend plugin is required by the [GitHub Workflows frontend plugin](../github-workflows/README.md). Install both plugins to enable GitHub workflow management in Backstage.

## Features

- Exposes GitHub workflows API endpoints at `/api/github-workflow-backend`
- Handles GitHub authentication securely on the backend
- Supports all GitHub workflow operations:
  - List workflows
  - List branches
  - Get default branch
  - Start workflow runs
  - Stop workflow runs
  - List jobs for workflow runs
  - Get workflow run details
  - Download job logs
  - List environments

## Installation

This plugin supports both **static linking** (traditional Backstage) and **dynamic plugin loading** (VeeCode DevPortal and Red Hat Developer Hub).

### Static Installation

Install the backend plugin package:

```bash
# From your root directory
yarn --cwd packages/backend add @veecode-platform/backstage-plugin-github-workflows-backend
```

Then add the plugin to your backend in `packages/backend/src/index.ts`:

```ts
const backend = createBackend();
// ...
backend.add(
  import('@veecode-platform/backstage-plugin-github-workflows-backend'),
);
```

### Dynamic Installation

Dynamic plugin installation is available for both **VeeCode DevPortal** and **Red Hat Developer Hub (RHDH)**.

#### VeeCode DevPortal

The plugin is **bundled in the file system** and ready to use. Enable it in `dynamic-plugins.yaml`:

```yaml
plugins:
  - package: ./dynamic-plugins/dist/veecode-platform-backstage-plugin-github-workflows-backend-dynamic
    disabled: false
```

#### OCI Distribution

This plugin ships as an OCI artifact through `devportal-plugin-export-overlays`.
DevPortal installs it from `quay.io/veecode`; see the [root README](../../../../README.md)
for the distribution flow.

## Configuration

The following configuration applies to all installation methods and must be added to your `app-config.yaml`:

### Option 1: GitHub App (Recommended)

GitHub Apps are preferred over personal access tokens for better security and permissions. The plugin uses Backstage's standard `ScmIntegrations` which automatically handles GitHub App authentication.

```yaml
integrations:
  github:
    - host: github.com
      apps:
        - appId: ${GITHUB_APP_ID}
          clientId: ${GITHUB_CLIENT_ID}
          clientSecret: ${GITHUB_CLIENT_SECRET}
          privateKey: |
            ${GITHUB_PRIVATE_KEY}
      # Optional fallback token if GitHub App auth fails
      # token: ${GITHUB_TOKEN}
```

**Required Environment Variables:**

- `GITHUB_APP_ID` - Your GitHub App ID
- `GITHUB_CLIENT_ID` - Your GitHub App Client ID
- `GITHUB_CLIENT_SECRET` - Your GitHub App Client Secret
- `GITHUB_PRIVATE_KEY` - Your GitHub App Private Key (PEM format, with newlines)

**For GitHub Enterprise:**

```yaml
integrations:
  github:
    - host: github.yourcompany.com
      apps:
        - appId: ${GITHUB_APP_ID}
          clientId: ${GITHUB_CLIENT_ID}
          clientSecret: ${GITHUB_CLIENT_SECRET}
          privateKey: |
            ${GITHUB_PRIVATE_KEY}
      apiBaseUrl: https://github.yourcompany.com/api/v3
```

**Required Permissions:**

This GitHub App must have the following permissions on repos:

- Actions: Read and write
- Contents: Read-only

**How to verify GitHub App authentication:**

When the plugin starts, you'll see log messages indicating which authentication method is being used:

```log
info: GitHub integration using GitHub App installation token for github.com/owner/repo
```

### Option 2: Personal Access Token Only

If you don't have a GitHub App, you can use a personal access token:

```yaml
integrations:
  github:
    - host: github.com
      token: ${GITHUB_TOKEN}
```

**Required Permissions:**

- `repo` - Full control of private repositories
- `workflow` - Update GitHub Action workflows

**Note:** The plugin will automatically try GitHub App authentication first, then fall back to the token if the app fails or isn't configured.

## Access

Every endpoint makes two checks before it calls GitHub, and answers `403` when one of them fails:

1. The caller has the permission for the operation. This check applies when `permission.enabled` is `true`.
2. The catalog has an entity that the caller can see and that points to the repository. The `github.com/project-slug` annotation of the entity gives the repository. The `url:` value in `backstage.io/source-location`, or in `backstage.io/managed-by-location` when the entity has no source location, gives the GitHub host. An entity without a `url:` location uses `github.com`.

A caller who passes both checks does not have to own the entity. The calls to GitHub use the credentials in `integrations.github`, not the account of the caller.

The plugin trusts the annotations of the entity: whoever can register or edit an entity chooses the repository it points to. Limit who can do that, and limit the repositories that the credentials in `integrations.github` reach.

A service token with `accessRestrictions` also needs an entry `plugin: catalog`, without `permission` or `permissionAttribute`, because the backend looks up the entity on behalf of the caller.

| Permission                  | Action   | Allows                                                           |
| --------------------------- | -------- | ---------------------------------------------------------------- |
| `github.workflow.read`      | `read`   | List workflows, branches, environments, and jobs, and read a run |
| `github.workflow.run`       | `create` | Start a workflow                                                 |
| `github.workflow.cancel`    | `delete` | Cancel a run                                                     |
| `github.workflow.logs.read` | `read`   | Download the log of a job                                        |

With the RBAC plugin, add the plugin ID to `permission.rbac.pluginsWithPermission`, so that RBAC lists these permissions:

```yaml
permission:
  enabled: true
  rbac:
    pluginsWithPermission:
      - github-workflow-backend
```

Then grant them to a role. This example is for an RBAC CSV policy:

```csv
p, role:default/developer, github.workflow.read, read, allow
p, role:default/developer, github.workflow.run, create, allow
p, role:default/developer, github.workflow.cancel, delete, allow
p, role:default/developer, github.workflow.logs.read, read, allow
```

A permission policy written in code can import the permissions from `@veecode-platform/github-workflows-common/permissions`.

## Development

This plugin backend can be started in a standalone mode from directly in this
package with `yarn start`. It is a limited setup that is most convenient when
developing the plugin backend itself.

### Testing in Isolation

When running the backend in isolation with `yarn start`, you can test the endpoints directly with curl. The dev setup uses mock authentication, so no auth headers are required. It answers with sample data, and its catalog has one entity, which points to `owner/repo`.

Set the repository:

```bash
export REPO_SLUG=owner/repo
```

Then test the endpoints:

```bash
# List workflows
curl "http://localhost:7007/api/github-workflow-backend/workflows?hostname=github.com&githubRepoSlug=${REPO_SLUG}&branch=main"

# List branches
curl "http://localhost:7007/api/github-workflow-backend/branches?hostname=github.com&githubRepoSlug=${REPO_SLUG}"

# Get default branch
curl "http://localhost:7007/api/github-workflow-backend/default-branch?hostname=github.com&githubRepoSlug=${REPO_SLUG}"

# List environments
curl "http://localhost:7007/api/github-workflow-backend/environments?hostname=github.com&githubRepoSlug=${REPO_SLUG}"

# Start a workflow
curl -X POST "http://localhost:7007/api/github-workflow-backend/start-workflow" \
  -H "Content-Type: application/json" \
  -d "{
    \"hostname\": \"github.com\",
    \"githubRepoSlug\": \"${REPO_SLUG}\",
    \"workflowId\": 1001,
    \"branch\": \"main\",
    \"inputs\": {}
  }"

# Get workflow run details
curl "http://localhost:7007/api/github-workflow-backend/workflow-run?hostname=github.com&githubRepoSlug=${REPO_SLUG}&runId=5001"

# List jobs for a workflow run
curl "http://localhost:7007/api/github-workflow-backend/jobs?hostname=github.com&githubRepoSlug=${REPO_SLUG}&id=5001"

# Download job logs
curl "http://localhost:7007/api/github-workflow-backend/download-logs?hostname=github.com&githubRepoSlug=${REPO_SLUG}&jobId=8001"

# Stop a workflow run
curl -X POST "http://localhost:7007/api/github-workflow-backend/stop-workflow" \
  -H "Content-Type: application/json" \
  -d "{
    \"hostname\": \"github.com\",
    \"githubRepoSlug\": \"${REPO_SLUG}\",
    \"runId\": 5001
  }"
```

## API Endpoints

The plugin exposes the following endpoints under `/api/github-workflow-backend`:

- `GET /workflows` - List workflows for a repository
- `GET /branches` - List repository branches
- `GET /default-branch` - Get the default branch
- `POST /start-workflow` - Start a workflow run
- `POST /stop-workflow` - Stop a workflow run
- `GET /jobs` - List jobs for a workflow run
- `GET /workflow-run` - Get workflow run details
- `GET /download-logs` - Download job logs
- `GET /environments` - List repository environments

## Full Stack Development

If you want to run the entire project, including the frontend, run `yarn start` from the root directory.

## Summary

This backend plugin is a critical component of the GitHub Workflows integration:

- **Static Wiring**: Add the backend plugin registration to `packages/backend/src/index.ts`
- **Dynamic Installation**:
  - **VeeCode DevPortal**: Bundled in file system, enable in `dynamic-plugins.yaml`
  - **OCI distribution**: The plugin ships through `devportal-plugin-export-overlays`; DevPortal installs it from `quay.io/veecode`. See the [root README](../../../../README.md) for the distribution flow.
- **Configuration**: GitHub App (recommended) or Personal Access Token in `app-config.yaml`
- **Frontend**: Works with the [GitHub Workflows frontend plugin](../github-workflows/README.md)
