# Change Log

## 0.19.0

### Minor Changes

- The changes of 0.15.0 to 0.18.1 reach the 4.x line, on Backstage 1.54.9.

  - Two defaults changed. To keep the figures of a portal that did not set them, set `aws.costInsights.opencost.platformNamespaces` and `aws.costInsights.usage.volumeStorageClass` before the upgrade, with the values listed under 0.18.0.
  - The action `get-cost-insights-aws-history` needs the `cost-insights-aws.cost.read` permission.
  - The cluster cost cards of the frontend need this version, and `aws.costInsights.opencost.baseUrl`.

## 0.18.1

### Patch Changes

- The action `get-cost-insights-aws-history` needs the `cost-insights-aws.cost.read` permission, as the `/v1` routes do. A caller without it gets a `NotAllowedError`. Give the permission to the users that run the action, and to the services whose access is restricted. With the permission framework disabled, the action answers every authenticated caller, as the routes do.

## 0.18.0

### Minor Changes

- d203c96: With `aws.costInsights.costExplorer.costMetric` set to `AmortizedCost` or `NetAmortizedCost`, the cluster lines of the cost per app follow what the bill charged for the EC2 machines, instead of OpenCost's list price. When those machines cost less than the whole cluster does in OpenCost, for example with Savings Plans or Spot, the cost page and the Costs tab change:

  - The cluster and idle lines of each app, and the platform services line, go down in the same proportion.
  - The unassigned cost goes up by the same amount.
  - The bill total and the shares of the cluster's capacity stay as they are.

  OpenCost's cost of the cluster also has volumes, load balancers and network, so the lines can go down at list price too. In the month in progress, only the days that are both on the bill and measured are compared.

  The report is computed when it is asked for, so past months change too. The lines keep OpenCost's price with any other metric, `UnblendedCost` (the default) included, when the bill has no cost for EC2 machines, or when the machines on the bill cost more than the cluster does in OpenCost.

  The in-cluster spend of yesterday and the 7-day cluster cost of an entity keep OpenCost's prices, and their cards now say so.

- 1b77143: The cost per app needs both `aws.costInsights.opencost.baseUrl` and `aws.costInsights.thanos.baseUrl` for its cluster, database and files lines. When only one of them is set, the backend logs a warning at startup that names the other. The cost page names each address that has no value, and the lines that need it.

  The database line also needs `aws.costInsights.usage.databaseVcpus`, the number of vCPUs of the database server. When it has no value, the cost page names it, and the backend logs one more warning at startup if either address is set.

- 9d83caf: Settings say which catalog entity is an app and how its namespaces and databases are named:

  - `aws.costInsights.appEntity.kind` and `aws.costInsights.appEntity.namespace`: the entity whose name is the app's name. The default is a `System` in the `default` namespace. The owner route, the Costs tab and the links of the cost page follow it.
  - `aws.costInsights.usage.namespaceTemplate`: the default is `{app}-{environment}`.
  - `aws.costInsights.usage.databaseTemplate`: the default is `{app}_{environment}`.

  With these keys unset, the figures and the stored days stay as they are. A new `databaseTemplate` makes the backend read the last 28 days again; the days before them count as not measured while it is in place.

- f552b2f: Two settings of the cost per app have a default that fits any cluster:

  - `aws.costInsights.opencost.platformNamespaces` defaults to `kube-system`. The cost of a workload in any other namespace goes to the app that its label names, or to no app. The report is computed when it is asked for, so past months change too.
  - `aws.costInsights.usage.volumeStorageClass` has no default. Without it, the files line is not measured for the days read from this version on, and the startup log and the cost page name the setting.

  A portal that did not set these keys used the values below. To keep the same figures, set them before the upgrade. A day that the backend reads before `volumeStorageClass: efs-apps` is set stays without a files line.

  ```yaml
  aws:
    costInsights:
      opencost:
        platformNamespaces:
          - kong
          - observability
          - kube-system
          - platform
          - platform-db
          - karpenter
          - reloader
          - keda
          - cnpg-system
          - external-secrets
          - opentelemetry-operator-system
      usage:
        volumeStorageClass: efs-apps
  ```

## 0.17.0

### Minor Changes

- `GET /v1/cost-per-app` gains `cluster`: what the bill charges for the EC2 instances (`machines`) and for EKS (`controlPlane`), and `usage`, the parts of the cluster's capacity used by the apps, by the platform with each of its namespaces, by other workloads, and by no one. `usage` is null when no day of the month was measured. The owner route does not carry it.
- `GET /v1/cost-per-app/bill?from=YYYY-MM-DD&to=YYYY-MM-DD` answers the same bill by day and service, for up to 366 days, behind the cost read permission. The bill of the month in progress is read once for both routes, so the days add up to the total of the table.
- The cost of an entity, of a linked account, of a group and of the organization reads every page of the services that Cost Explorer returns.

## 0.16.0

### Minor Changes

- 6c1edbb: The cluster cost cards read their figures through this plugin's backend instead of the Backstage proxy, so a portal can close that proxy. The backend reads OpenCost itself, at `aws.costInsights.opencost.baseUrl`, and answers two new routes:

  - `GET /v1/cluster-cost/yesterday` gives the cluster's spend and efficiency of yesterday. It needs the cost read permission.
  - `GET /v1/cluster-cost/entity/:namespace/:kind/:name` gives the 7-day cost of one entity. The server reads the namespace or label from the entity, and the browser sends only the entity reference. It needs the cost read permission too.

  Each read is reduced to the fields the cards show. With the response cache on, yesterday's read is kept for the cache's default TTL (a day unless configured) and the 7-day read for an hour, so an app published during the day shows within that hour. Concurrent reads of one figure share one OpenCost call, and a read is given up after 45 seconds. When OpenCost fails, the routes answer 502 and the reason goes to the backend log. Without `opencost.baseUrl` the routes answer 503 with the code `opencost-not-configured`, and the cards say the cost is off. The frontend no longer calls the proxy path for OpenCost.

  Upgrade the backend to 0.16.0 and set `opencost.baseUrl` before the frontend goes to 0.8.0 and before you close the proxy: an older backend does not have these routes.

## 0.15.1

### Patch Changes

- The error messages and line labels of the cost per app API are in English. The `label` of each line changes its text; its `key`, which clients read, stays the same.

## 0.15.0

### Minor Changes

- The database line shows from the first hour with a load sample. Before, a month with samples in less than 90% of its measured hours had no database line and no app totals. Hours without a sample still take the average of the measured hours.

  An app's total leaves out a database or files line that the month did not measure, instead of being null; that cost stays in not assigned, so the parts still add up to the bill. The total is null only without cluster data.

  `coverage` gains `databaseLoadHours`, the hours of the database days that have a load sample.

## 0.14.0

### Minor Changes

- d1f2bf9: The cost per app no longer divides the platform among the apps by their cluster weight. The platform namespaces' cluster cost and the bill's shared AWS services become one `platform` line, kept apart from every app and not split among them. An app's cost is only what it consumes: cluster direct, idle, database and files, so the `platformServices` and `sharedAws` lines are gone from each app's amounts and from the owner route. Not assigned is the bill minus the apps and the platform, so the rows and the platform still add up to the bill.

  `GET /v1/cost-per-app` gains a top-level `platform` object with `services` and `sharedAws` (each `{ status, amount }`, in dollars) and `total`. `services` is unavailable without cluster data; `total` is null when `services` is.

## 0.13.0

### Minor Changes

- 7f01348: The cost per app no longer reads a whole month from OpenCost and Thanos when a report is asked for. With `opencost.baseUrl` and `thanos.baseUrl` set, the plugin keeps one row per closed UTC day in its own database (table `cost_per_app_days`, created by a migration in `migrations/`), and a scheduled task, `cost-per-app-usage-days`, reads each missing day of the last 28 every hour, one day and one call at a time. A month is the sum of its stored days plus the bill, so the report answers in about the time of the database read and the Cost Explorer call. A day keeps its numbers after Thanos drops the raw data.

  A day is stored only when OpenCost answers both without and with shared idle. A row records the version and the settings it was read with (label key, environments, database selector, storage class); after a settings change, the days still in Thanos are read again and older ones drop out of the report instead of mixing. A call that does not answer in 2 minutes fails the day, and a run the scheduler cancels stops before the next day.

  An open month covers the days up to yesterday. The report and both routes carry `coverage`: the days of the period, and the days with cluster, database and file data. Without any cluster day, an app's cluster, idle, platform services and shared AWS lines, and the unassigned total, are unavailable instead of zero. The database size and server split use the days with database data, and the file split the days with volume data. Thanos queries ask for `partial_response=false`.

  The `/v1/cost-per-app` routes are no longer kept in the response cache, so a new day shows up within the hour; the month's Cost Explorer bill is cached instead, with the same `cache` settings. `createCostPerAppSourceFromConfig` now takes the `database`, `scheduler`, `logger` and `cache` services. Without the OpenCost and Thanos URLs, the plugin opens no database and schedules nothing.

## 0.12.0

### Minor Changes

- 12d222f: The database cost is divided by the server's load and by each database's size. Three settings under `aws.costInsights.usage` control it: `databaseVcpus` is the vCPU count of the server that hosts the app databases, and without it the database line is unavailable; `databaseIdle` is `share` to divide the server's unused capacity among apps, or `platform` (the default) to leave it in Unassigned; `databaseMetricSelector` holds the label matchers that select the database load metric, such as `job="name"`. The per-app route no longer returns the server's totals to an app owner, only the app's own share.
- 12d222f: Add per-app cost lines and an admin table of cost per app, reading OpenCost, Cost Explorer and Thanos on the server. The split rules for the database and the shared services are read from the plugin configuration. Error responses are no longer kept in the response cache. The new `aws.costInsights.costExplorer.linkedAccountId` names the linked account whose bill is split among apps, apart from `costExplorer.accountId`, which only picks the credentials; without it the bill is not filtered by account.

  An app's owners read its cost at `GET /v1/cost-per-app/entity/:namespace/:kind/:name?month=YYYY-MM` without the `cost-insights-aws.cost.read` permission. The plugin reads the entity from the catalog with the caller's credentials and allows the request when the user, or one of their groups, owns it. The app is the entity's name. The admin table at `GET /v1/cost-per-app` and the other `/v1` routes, including `/v1/entity`, still require the permission. Owner access covers only the app's System entity in the `default` namespace, so an entity of another kind or namespace with the same name gets 403. Without the permission, the response also leaves out the database sessions and capacity share, which would reveal the server's total. `createRouter` now takes the `catalog` and `userInfo` services.

All notable changes to this project will be documented in this file.
See [Conventional Commits](https://conventionalcommits.org) for commit guidelines.

## [0.7.1](https://github.com/awslabs/backstage-plugins-for-aws/compare/@aws/cost-insights-plugin-for-backstage-backend@0.7.0...@aws/cost-insights-plugin-for-backstage-backend@0.7.1) (2026-04-23)

**Note:** Version bump only for package @aws/cost-insights-plugin-for-backstage-backend

# [0.7.0](https://github.com/awslabs/backstage-plugins-for-aws/compare/@aws/cost-insights-plugin-for-backstage-backend@0.6.1...@aws/cost-insights-plugin-for-backstage-backend@0.7.0) (2025-11-14)

### Bug Fixes

- **deps:** update dependency @backstage-community/plugin-cost-insights-common to ^0.9.0 ([#464](https://github.com/awslabs/backstage-plugins-for-aws/issues/464)) ([19fc71b](https://github.com/awslabs/backstage-plugins-for-aws/commit/19fc71b9a52b30bbc2e210476c9e1a13c3970c1c))
- use nullish coalescing for cache enable config ([#490](https://github.com/awslabs/backstage-plugins-for-aws/issues/490)) ([edbfe6f](https://github.com/awslabs/backstage-plugins-for-aws/commit/edbfe6fc921b257a7c9807b5971cffb592d4fdad))

### Features

- Actions registry integration to ECS, CodePipeline and Cost Insights ([#491](https://github.com/awslabs/backstage-plugins-for-aws/issues/491)) ([692b0f0](https://github.com/awslabs/backstage-plugins-for-aws/commit/692b0f024d66d1bdaecb59f4c68951874db0b81a))

## [0.6.1](https://github.com/awslabs/backstage-plugins-for-aws/compare/@aws/cost-insights-plugin-for-backstage-backend@0.6.0...@aws/cost-insights-plugin-for-backstage-backend@0.6.1) (2025-11-07)

**Note:** Version bump only for package @aws/cost-insights-plugin-for-backstage-backend

# [0.6.0](https://github.com/awslabs/backstage-plugins-for-aws/compare/@aws/cost-insights-plugin-for-backstage-backend@0.5.0...@aws/cost-insights-plugin-for-backstage-backend@0.6.0) (2025-09-19)

### Bug Fixes

- **deps:** update dependency @backstage-community/plugin-cost-insights-common to ^0.6.0 ([#379](https://github.com/awslabs/backstage-plugins-for-aws/issues/379)) ([061c19d](https://github.com/awslabs/backstage-plugins-for-aws/commit/061c19dbf6e782a75a33dbf682ecfc280b99bb3d))

### Features

- Bump Backstage framework version to 1.43.1 ([#436](https://github.com/awslabs/backstage-plugins-for-aws/issues/436)) ([328c3ee](https://github.com/awslabs/backstage-plugins-for-aws/commit/328c3ee74d67b78432d51ba29e6aef16e94bec25))

# [0.5.0](https://github.com/awslabs/backstage-plugins-for-aws/compare/@aws/cost-insights-plugin-for-backstage-backend@0.4.0...@aws/cost-insights-plugin-for-backstage-backend@0.5.0) (2025-05-28)

### Features

- **cost-insights:** Allow setting the cost metric in config ([#338](https://github.com/awslabs/backstage-plugins-for-aws/issues/338)) ([07c2844](https://github.com/awslabs/backstage-plugins-for-aws/commit/07c28441c5903085d15fa8a8728cce5329ea7ac5))

# [0.4.0](https://github.com/awslabs/backstage-plugins-for-aws/compare/@aws/cost-insights-plugin-for-backstage-backend@0.3.1...@aws/cost-insights-plugin-for-backstage-backend@0.4.0) (2025-03-06)

### Features

- **cost-insights:** Allow more flexible cost category selection ([#336](https://github.com/awslabs/backstage-plugins-for-aws/issues/336)) ([49e26a3](https://github.com/awslabs/backstage-plugins-for-aws/commit/49e26a3187f02e6927823ad3cde51dff642df7d1))

## [0.3.1](https://github.com/awslabs/backstage-plugins-for-aws/compare/@aws/cost-insights-plugin-for-backstage-backend@0.3.0...@aws/cost-insights-plugin-for-backstage-backend@0.3.1) (2025-02-07)

### Bug Fixes

- Use correct date format for costs ([#329](https://github.com/awslabs/backstage-plugins-for-aws/issues/329)) ([8857663](https://github.com/awslabs/backstage-plugins-for-aws/commit/8857663f418075886f9356aed652d4f987c1b79c))

# [0.3.0](https://github.com/awslabs/backstage-plugins-for-aws/compare/@aws/cost-insights-plugin-for-backstage-backend@0.2.0...@aws/cost-insights-plugin-for-backstage-backend@0.3.0) (2024-11-29)

### Features

- Upgrade to Backstage 1.33 ([#285](https://github.com/awslabs/backstage-plugins-for-aws/issues/285)) ([441593f](https://github.com/awslabs/backstage-plugins-for-aws/commit/441593f59486af9e2330b935b1e92dc80a509555))

# [0.2.0](https://github.com/awslabs/backstage-plugins-for-aws/compare/@aws/cost-insights-plugin-for-backstage-backend@0.1.3...@aws/cost-insights-plugin-for-backstage-backend@0.2.0) (2024-09-19)

### Features

- Use serviceRefs for backend services ([#241](https://github.com/awslabs/backstage-plugins-for-aws/issues/241)) ([339b2ed](https://github.com/awslabs/backstage-plugins-for-aws/commit/339b2ed95309aa4641e85763e830902b15ba1413))

## [0.1.3](https://github.com/awslabs/backstage-plugins-for-aws/compare/@aws/cost-insights-plugin-for-backstage-backend@0.1.2...@aws/cost-insights-plugin-for-backstage-backend@0.1.3) (2024-08-29)

**Note:** Version bump only for package @aws/cost-insights-plugin-for-backstage-backend

## [0.1.2](https://github.com/awslabs/backstage-plugins-for-aws/compare/@aws/cost-insights-plugin-for-backstage-backend@0.1.1...@aws/cost-insights-plugin-for-backstage-backend@0.1.2) (2024-08-29)

### Bug Fixes

- Added package metadata for publishing ([c674b9f](https://github.com/awslabs/backstage-plugins-for-aws/commit/c674b9fee77bd91567615f8adc4c1688da93ee3f))

## [0.1.1](https://github.com/awslabs/backstage-plugins-for-aws/compare/@aws/cost-insights-plugin-for-backstage-backend@0.1.0...@aws/cost-insights-plugin-for-backstage-backend@0.1.1) (2024-08-29)

**Note:** Version bump only for package @aws/cost-insights-plugin-for-backstage-backend

# 0.1.0 (2024-08-01)

### Features

- Cost Insights implementation with Cost Explorer API ([#188](https://github.com/awslabs/backstage-plugins-for-aws/issues/188)) ([ec9b3a4](https://github.com/awslabs/backstage-plugins-for-aws/commit/ec9b3a474d157d3307054a1badeb8e60dc141de4))
