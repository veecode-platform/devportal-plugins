# @veecode-platform/plugin-aws-cost-insights

## 0.12.0

### Minor Changes

- The exports of the old frontend system move from the package root to `./legacy`. The root keeps the plugin of the new frontend system as the default export, and what both systems use.

  **Breaking.** An app on the old frontend system changes the import path:

  ```diff
  - import { CostInsightsIcon } from '@veecode-platform/plugin-aws-cost-insights';
  + import { CostInsightsIcon } from '@veecode-platform/plugin-aws-cost-insights/legacy';
  ```

  In a dynamic plugin configuration of the old system, add `module: Legacy` next to the `importName` of each export listed below.

  Moved: `CostInsightsIcon`, `CostInsightsLabelDataflowInstructionsPage`, `CostInsightsPage`, `CostInsightsProjectGrowthInstructionsPage`, `EntityAppCostContent`, `EntityClusterCostCard`, `EntityCostInsightsContent`, `GlobalClusterCostCard`, `awsCostInsightsPlugin`, `costInsightsAwsPlugin`. A portal on the new frontend system needs no change.

## 0.11.0

### Minor Changes

- The cost page with four tabs, the prices of the bill and the settings of 0.7.0 to 0.10.0 reach the 4.x line, on Backstage 1.54.9 and the new frontend system.

  - A user without the `cost-insights-aws.cost.read` permission reads the name of that permission on every tab of the cost page, on the Costs tab and on the two cluster cost cards.
  - Without `aws.costInsights.opencost.baseUrl`, the two cluster cost cards name that setting.
  - Set `aws.costInsights.opencost.baseUrl` in the backend. The cards no longer read OpenCost through the Backstage proxy, so a proxy entry kept only for them can go.

## 0.10.0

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

## 0.9.0

### Minor Changes

- The cost page has four tabs instead of one long list and a "Diagnostics" section. Overview shows how the bill splits between the apps, the platform, the idle database and other costs, the apps that cost the most, the cluster and the database, the cost of each day and the last six months. Applications lists the apps beside the detail of the one chosen, and folds the smallest into one row. Cluster and database shows what each one costs, who used it, and how much of the money was idle, and ends with the cluster's spend and efficiency of yesterday. AWS bill shows any period by day and by service, for the current account, a group, a linked account or the whole organization. The tab, the month and the app are in the address.

  Cards sit on one three-column grid with fixed heights, and on one column in a narrow window.

- The Costs tab of an app shows the month and the last six months side by side. The technical section is gone: the AWS cost of the entity's tags shows under the month to holders of the cost read permission, by day and by service, or as one total for a kind that the backend does not split by service. Under it, the entity's cluster cost shows to the same holders when the entity has the label selector annotation.
- An app of the list links to the Costs tab of its System. It linked to a Component of the same name, which an app does not have.
- Amounts follow the language of the portal, a share under 0.1% no longer shows as 0%, and a custom period starts on the day chosen instead of the day before.
- The two cluster cost cards keep their figures and states. The spend of yesterday is the last row of the Cluster and database tab, whatever month it shows. The cluster cost of an entity is on its Costs tab, after the AWS card. A missing figure shows a dash, never zero.
- The daily chart, the AWS bill of the configured account, and the cost of the cluster, need version 0.17.0 of the backend. With an older one, the other scopes of the AWS bill and the rest of the page still work.

## 0.8.0

### Minor Changes

- 6c1edbb: The cluster cost cards read their figures through this plugin's backend instead of the Backstage proxy, so a portal can close that proxy. The backend reads OpenCost itself, at `aws.costInsights.opencost.baseUrl`, and answers two new routes:

  - `GET /v1/cluster-cost/yesterday` gives the cluster's spend and efficiency of yesterday. It needs the cost read permission.
  - `GET /v1/cluster-cost/entity/:namespace/:kind/:name` gives the 7-day cost of one entity. The server reads the namespace or label from the entity, and the browser sends only the entity reference. It needs the cost read permission too.

  Each read is reduced to the fields the cards show. With the response cache on, yesterday's read is kept for the cache's default TTL (a day unless configured) and the 7-day read for an hour, so an app published during the day shows within that hour. Concurrent reads of one figure share one OpenCost call, and a read is given up after 45 seconds. Without `opencost.baseUrl` the routes answer 503 with the code `opencost-not-configured`, and the cards say the cost is off. The frontend no longer calls the proxy path for OpenCost.

  Upgrade the backend to 0.16.0 and set `opencost.baseUrl` before the frontend goes to 0.8.0 and before you close the proxy: an older backend does not have these routes.

## 0.7.0

### Minor Changes

- A month with no database or files measurement shows each app's total for what was measured, with one note that names the lines left out, instead of a warning that counts every app. The history marks that month as incomplete, and two months are compared only when their totals leave out the same lines. The coverage note also says how many hours of database use were measured when some are missing.

## 0.6.1

### Patch Changes

- Translations reach the dynamic portal: the app translations module is now the default export of a second exposed module, `./translations`.

## 0.6.0

### Minor Changes

- 27737da: The cost per app shows the platform as its own line instead of dividing it among the apps. In the admin view, a Platform row and tile hold the platform services and shared AWS, between the apps and Unassigned, and the Shared AWS column is gone. The owner view shows only the app's own lines, with a note under its cost that the platform costs are kept in the admin view. The admin history chart has a platform stack. A table from a backend without the platform field renders without the Platform row or tile.

## 0.5.1

### Patch Changes

- 7f01348: The cost per app table and the app's Costs tab say how many days of the period had cluster, database and file data when any source missed a day, from the new `coverage` field of the backend's response.

## 0.5.0

### Minor Changes

- 12d222f: Daily costs draw as lines, and the breakdown by service draws as a stacked area. The tooltip of a day lists up to eight services, then a line with the count of the other services ("+N other services"), so it stays readable when an app uses many services.
- 12d222f: The database cost of an app is split into a server part and a data part. On the app's cost tab the database line opens with a control: its Server row shows the app's average active sessions and its share of the shared server's capacity, and its Data row shows the size of the app's database. A help button on the line explains what changes the amount. On the admin page a card shows the shared database server's cost for the month and how it is divided among the apps.
- 12d222f: Rebuild the Costs tab of an app around the calendar month. The month card shows the month's total, the database and file share, the change against the previous month in dollars, and the cost groups as one strip. On wide screens the month's itemized bill sits beside that summary, with a share and an amount for each cost line and an explanation for each line. Up to six months of history load only when they are opened. The card appears for every app on the platform cluster, even without an AWS tag. The AWS and in-cluster figures move into a collapsed section, each with its own period. A link with a month parameter opens that month.

  App owners see their own app's cost on this tab without the `cost-insights-aws.cost.read` permission: the month card reads `GET /v1/cost-per-app/entity/:namespace/:kind/:name`. The technical section, with the AWS and in-cluster cards, shows only to holders of the permission, and the admin table still requires it. The month card shows only on the app's System entity, not on its Components.

- 12d222f: The admin cost page opens on the calendar month. The per-application card comes first, with a summary of the AWS bill, what is assigned to apps and what is unassigned, and a ranking table of applications with a column for each cost line. The unassigned part is pinned below the table and explained. Yesterday's in-cluster spend replaces the old monthly projection, and the 90-day AWS bill moves into a collapsed Diagnostics section.
- 12d222f: Show the cost of each app in the entity cost tab, line by line (direct cluster cost, idle cluster capacity, platform services in the cluster, database, files, and shared AWS costs) with a total and a month selector. The cost page now lists one row per application for administrators, with the same lines, an unassigned row, sorting, and each app's share of the AWS bill.

## 0.4.0

### Minor Changes

- c98f351: The entity cluster cost card finds an entity's in-cluster cost by its Kubernetes label selector when the selector is a single `key=value` term, instead of showing no workload for it. Such a selector wins over the namespace and `kubernetes-id` annotations; any other selector keeps the namespace matching. The card shows the last 7 days and a monthly projection of that total.
