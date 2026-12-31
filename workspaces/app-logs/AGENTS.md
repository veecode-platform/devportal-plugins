## Commands

Run commands from `workspaces/app-logs/`.

- `yarn install` — install the workspace dependencies.
- `yarn start` — run the dev shell (`packages/backend`) with the plugin loaded.
- `yarn tsc:full`, `yarn test:all`, `yarn prettier:check`, `yarn lint:all`, `yarn build:all` — run the local gates. `build:all` needs the declarations that `tsc:full` emits, so run them in that order.
- `make build-dynamic` — build the gates and export the plugin as a dynamic plugin.
- `yarn dev:dynamic` — export the plugin into the `devportal-local` proof runner; follow the full command it prints.

## Layout

`plugins/app-logs-backend` is the `backend-plugin` product package. It registers one action in the actions registry,
`get-app-logs`, which the portal's MCP server exposes as a tool, and the permission `app-logs.read.all`.

In `src/`, `access.ts` decides who may read, `window.ts` reads the period, `loki.ts` queries, `events.ts` reads the formats,
`problems.ts` and `requests.ts` sort and count, `coverage.ts` finds silences, `state.ts` reads Kubernetes, `answer.ts` puts
the answer together, `nextStep.ts` holds every sentence and `action.ts` holds the contract of the tool.

## Architecture

The access check runs before any request to Loki or Kubernetes. Text of a log goes only in `untrusted` fields, after
`redact.ts`. Every regular expression that runs over a line must take linear time: `parts.test.ts` has the hostile lines.
Keep workspace-only decisions in `DECISIONS.md` and do not copy cross-workspace rules into this file.

## How to test

Use the [four proofs and official flow](../../CONTRIBUTING.md#the-four-proofs-and-the-official-test-flow).
For this `backend-plugin`, proof 1 is `yarn test:all`, with a fake Loki, a fake Kubernetes plugin and a fixed clock. Proof 2
is `/api/app-logs/health` and the tool in the portal's MCP list in devportal-local.

## Pull requests and changesets

Follow [Pull requests](../../CONTRIBUTING.md#pull-requests). The product package is private and ships through the
export overlay. Record workspace-only decisions in `DECISIONS.md`.
