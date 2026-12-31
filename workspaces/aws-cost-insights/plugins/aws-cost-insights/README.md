# Cost Insights AWS plugin for Backstage - Frontend

This package is the frontend of the Cost Insights AWS plugin. It shows the AWS
cost and the cluster cost on one cost page, and the cost of one entity on the
entity's Costs tab. It reads its data through the backend package,
`@aws/cost-insights-plugin-for-backstage-backend`.

## The cost page

The page lives at `/cost-insights` (the menu item is "Cost Insights"). It has
four tabs. The tab, the month and the app are in the address, so a view can be
linked and the browser's back button works.

| Tab                  | Address                   | What it shows                                                                                                                                                                                   |
| -------------------- | ------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Overview             | `?tab=overview` (default) | How the bill splits between the apps, the platform, the idle database and other costs; the apps with the highest cost; the cluster and the database; the cost of each day; the last six months. |
| Applications         | `?tab=apps`               | The apps of the month, with the detail of the one chosen. `&app=<name>` opens that app. The smallest apps fold into one row.                                                                    |
| Cluster and database | `?tab=infrastructure`     | What the shared database server and the cluster cost, who used them, and how much was idle. Its last card is the cluster spend and efficiency of yesterday.                                     |
| AWS bill             | `?tab=bill`               | The bill of a period, by day and by service, for the current account, a group, a linked account or the whole organization.                                                                      |

`?month=YYYY-MM` picks the month of the tables. The month list holds the open
month and the six closed months before it. Without a valid month, the page
shows the last closed month.

The yesterday card does not depend on the month. It keeps showing when the
month's table fails to load.

## The Costs tab of an entity

The `EntityAppCostContent` export renders the Costs tab. What it shows depends on
the entity's annotations and on the cost read permission:

| Entity has                                                                            | Shows                                                                                                                                         | Needs the cost read permission                      |
| ------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------- |
| `backstage.io/kubernetes-label-selector` on the entity of an app                      | The month cost of the app and its last six months. A link with `?month=` opens that month; picking another month does not change the address. | No for the owner of the entity; yes for anyone else |
| `aws.amazon.com/cost-insights-tags` or `aws.amazon.com/cost-insights-cost-categories` | The AWS card: the cost of the tags, by day and by service.                                                                                    | Yes                                                 |
| `backstage.io/kubernetes-label-selector`                                              | The in-cluster card: the cost of the entity over the last 7 days.                                                                             | Yes                                                 |

The entity of an app is a `System` in the `default` namespace. The backend keys
`aws.costInsights.appEntity.kind` and `aws.costInsights.appEntity.namespace`
choose another one, and the links from the cost page to the tab follow them.

The AWS card and the in-cluster card come after the month, or alone when the
entity has no month. With neither annotation, the tab says that cost tracking is
not configured for the entity.

## Cards and exports

The package exports these components from `src/index.ts`:

- `CostInsightsPage`: the cost page described above.
- `EntityAppCostContent`: the entity's Costs tab.
- `EntityCostInsightsContent`: the AWS card alone.
- `GlobalClusterCostCard`: yesterday's cluster spend and efficiency. It reads
  `GET /v1/cluster-cost/yesterday`.
- `EntityClusterCostCard`: the 7-day cluster cost of one entity. It reads
  `GET /v1/cluster-cost/entity/:namespace/:kind/:name`.

Both cluster cards show the cost at OpenCost's own prices, which can differ from
what the bill charges for the machines.

They have the same states:

- Off: the backend has no OpenCost address. The card names the missing
  setting, `aws.costInsights.opencost.baseUrl`, with no retry.
- Forbidden: the caller lacks the cost read permission. The card names it.
- Error: the card shows the error. The yesterday card has a retry button.
- A figure the backend does not report shows a dash, never zero.

Amounts and percentages use the locale of the portal.

## Permission and requirements

The cost page and the cost cards need the `cost-insights-aws.cost.read`
permission. The backend checks it on every route under `/v1`, except the owner
route of one app: the owner of that app's entity can still read the app's month.

- `costInsights.engineerCost`: a required key of the frontend configuration, a
  number. Without it, the portal does not start. The `app-config.dynamic.yaml` of
  this package sets it to `0`. When you write your own configuration, add it:

  ```yaml
  costInsights: { engineerCost: 0 }
  ```

- Cluster cards: backend 0.16.0 or later, with `aws.costInsights.opencost.baseUrl`
  set in the backend. Without that address, the cards name the missing setting.
- Daily chart, cluster cost of the apps, and the AWS bill of the configured
  account: backend 0.17.0 or later. With an older backend, the daily chart shows
  its own error, the cluster cost of the Cluster and database tab shows as not
  measured, and the AWS bill tab shows an error for the configured account. The
  other scopes of that tab and the rest of the page still work.

## Development

From this package directory:

- `yarn test`: the unit tests of this package.
- `yarn lint`: the linter of this package.
- `yarn build`: the build of this package.

From the workspace root, `workspaces/aws-cost-insights`:

- `yarn tsc:full`: the type check of the workspace.
