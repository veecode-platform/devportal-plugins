# platform-value

This workspace holds the platform value plugins. They add a Value tab next to Red Hat's Adoption Insights, in one
page under Administration > Adoption Insights. The Value tab shows what the platform saves, read from the systems
every day: time saved by templates, queue avoided, loss avoided and adoption.

| Package                          | Role                                                   |
| -------------------------------- | ------------------------------------------------------ |
| `plugins/platform-value`         | Frontend: the page, its Adoption and Value tabs.       |
| `plugins/platform-value-backend` | Backend: collects daily readings and serves them.      |
| `plugins/platform-value-common`  | Shared types and the `platform-value.read` permission. |

The decisions behind the design are in [DECISIONS.md](DECISIONS.md).

## Local flow

```bash
yarn install
yarn tsc:full && yarn test:all
yarn dev:dynamic
```

`yarn dev:dynamic` exports both plugins into `devportal-local` and prints the Compose command that starts the
portal. It does not publish anything. The runner configuration is [dynamic-plugins.yaml](dynamic-plugins.yaml): it
installs the three Adoption Insights plugins from the catalog index, registers the example templates in
[examples/](examples/), and collects every two minutes instead of once a day.

To see numbers, open Self-service, run "Create a sandbox environment" a few times (tick "Make this run fail" once),
then open Administration > Adoption Insights > Value and press "Collect now".

## Configuration

The backend options are documented in
[plugins/platform-value-backend/config.d.ts](plugins/platform-value-backend/config.d.ts). The frontend needs the
route and menu entries shown in `dynamic-plugins.yaml`, and Adoption Insights must keep a route of its own (see
PDR-001).
