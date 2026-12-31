# Cost Insights AWS plugin for Backstage - Backend

This package is the backend of the Cost Insights AWS plugin. It reads AWS Cost
Explorer, the cluster cost from OpenCost, and the database and file usage, and
serves them to the frontend package `@veecode-platform/plugin-aws-cost-insights`.

## Routes

Every route under `/v1` needs the `cost-insights-aws.cost.read` permission, with
one exception: the owner route of one app, described below. `GET /health` needs
no authentication.

Cost per app:

- `GET /v1/cost-per-app?month=YYYY-MM`: the table of one month, with one row per
  app, the platform and the unassigned cost. `sort` is `total` (the default) or
  `databaseAndFiles`. The table has `cluster`, what the bill charges for the EC2
  instances and EKS, and how the cluster's capacity was used. `usage` is null
  when no day of the month was measured. `missingSettings` names each setting
  with no value and the lines that need it.
- `GET /v1/cost-per-app/bill?from=YYYY-MM-DD&to=YYYY-MM-DD`: the bill by day and
  by service, for up to 366 days. The days add up to the bill of the table.
- `GET /v1/cost-per-app/entity/:namespace/:kind/:name?month=YYYY-MM`: the owner
  view of one app. The owner of the app's entity can read it without the
  permission, and gets only the app's own lines. An entity the caller cannot see
  answers 404.

Cluster cost, read from OpenCost:

- `GET /v1/cluster-cost/yesterday`: the cluster's spend and efficiency of yesterday.
- `GET /v1/cluster-cost/entity/:namespace/:kind/:name`: the 7-day cost of one entity.
  The server reads the namespace or label from the entity, so the caller sends
  only the entity reference.

AWS cost from Cost Explorer:

- `GET /v1/entity/:namespace/:kind/:name/:intervals`: the AWS cost of the
  entity's tags.
- `GET /v1/projects` and `GET /v1/project/:project/:intervals`: the linked
  accounts, and the cost of one of them.
- `GET /v1/org/:intervals`: the cost of the whole organization.

`:intervals` is an ISO 8601 interval of three parts separated by `/`, the first
of them `R<count>`.

Both cluster routes need the cost read permission. Each read is reduced to the
fields the cluster cards show, at OpenCost's own prices. Without a configured
OpenCost address, the routes answer 503 with the code `opencost-not-configured`.

## Actions

The plugin registers one action in the actions registry:

- `get-cost-insights-aws-history`: the AWS cost of the tags of one catalog
  entity, by day or by month.

The action needs the `cost-insights-aws.cost.read` permission. The owner of the
entity needs it too. A caller without it gets a `NotAllowedError`, and the action
reads nothing. With the permission framework disabled, the action and the `/v1`
routes answer every authenticated caller.

## Configuration

- `aws.costInsights.opencost.baseUrl`: the OpenCost API, reachable from the
  backend. The backend calls it with no authentication headers, so the address
  must answer without them. The cluster cards show the figures in US dollars, so
  OpenCost has to report its costs in USD. Without this key, the cluster cards
  show as turned off, and every cluster line of the cost per app is unmeasured.
- `aws.costInsights.opencost.labelKey`: the label whose value names the app on
  each pod. Default: `app.kubernetes.io/part-of`.
- `aws.costInsights.opencost.platformNamespaces`: the namespaces of the platform.
  Their cost is the platform line, not divided among apps. Default: `kube-system`.
  List here the namespaces of the ingress, the monitoring and the operators too:
  a workload outside the list counts for the app that its label names, or for no
  app. The report is computed when it is asked for, so a change applies to past
  months too.
- `aws.costInsights.thanos.baseUrl`: the Thanos Query API, read for the database
  and volume usage. The backend calls it with no authentication headers.
- The cluster, database and files lines of the cost per app need both
  `opencost.baseUrl` and `thanos.baseUrl`. With only one of them, the lines are
  unmeasured, and the startup log and the cost page name the missing setting.
- `aws.costInsights.appEntity`: the `kind` and `namespace` of the catalog entity
  that is an app. Default: a `System` in the `default` namespace.
- `aws.costInsights.usage`: the rules that split database and file costs. The
  database line is unavailable without `databaseVcpus`.
- `aws.costInsights.usage.environments`, `usage.namespaceTemplate` and
  `usage.databaseTemplate`: how the namespaces and the databases of an app are
  named. See [How a cost finds its app](#how-a-cost-finds-its-app).
- `aws.costInsights.usage.volumeStorageClass`: the storage class of the EFS
  volumes measured per app. It has no default. Without it, the files line is not
  measured and the EFS cost stays unassigned.
- `aws.costInsights.costExplorer.sharedServices`: the AWS service names whose cost
  is the platform's shared line, not divided among apps. Default: Amazon Elastic
  Container Service for Kubernetes, Amazon Elastic Load Balancing, Amazon
  CloudFront, Amazon Cognito and AmazonCloudWatch.
- `aws.costInsights.costExplorer.linkedAccountId`: a quoted 12-digit id of the
  linked account whose bill is split among apps. Unset, no linked account filter
  applies. Every RDS and EFS charge of that account is split, so keep only the
  apps' database server and file system in it.

## How a cost finds its app

The name of an app joins every source. It is the same text in each of them:

| Source                | Where the app name is                                  | Setting                                         |
| --------------------- | ------------------------------------------------------ | ----------------------------------------------- |
| Catalog               | The name of a `System` in the `default` namespace      | `appEntity.kind`, `appEntity.namespace`         |
| Cluster cost          | The value of the pod label `app.kubernetes.io/part-of` | `opencost.labelKey`                             |
| Files, by namespace   | `{app}` in the namespace name `{app}-{environment}`    | `usage.namespaceTemplate`, `usage.environments` |
| Database, by database | `{app}` in the database name `{app}_{environment}`     | `usage.databaseTemplate`, `usage.environments`  |

`usage.environments` lists the environments, and its default is only `dev`: list
all of yours. A database or a namespace of an environment outside the list has
no app. Its load on the database server stays unassigned, and its part of the file
storage and of the database storage is divided among the apps of the listed
environments.

For example, for the namespace `prod-shop` and the database `prod_shop` of the
Component `shop`:

```yaml
aws:
  costInsights:
    appEntity:
      kind: Component
      namespace: default
    usage:
      environments: [dev, prod]
      namespaceTemplate: '{environment}-{app}'
      databaseTemplate: '{environment}_{app}'
```

- A template has `{app}` and `{environment}` once each, with letters, digits, `-`
  and `_` around them. Quote it in YAML.
- In a database name, the app has 3 to 34 characters: lowercase letters, digits
  and `-`, starting with a letter and ending with a letter or a digit.
- An app named `apps` gets no file cost: with the default template, `apps-dev` is
  a namespace that several apps share.
- `appEntity` also reaches the browser, where the Costs tab and the links of the
  cost page read it.
- A new `namespaceTemplate` applies to the days already stored. A new
  `databaseTemplate`, list of environments or storage class makes the plugin read
  the days again, as far back as 28 days; the days before them count as not
  measured while that setting is in place.

## How the cluster lines are priced

OpenCost prices the machines at list price. The bill can charge less for them,
for example with Savings Plans or Spot. When
`aws.costInsights.costExplorer.costMetric` is `AmortizedCost` or
`NetAmortizedCost`, the cluster and idle lines of each app and the platform
services line are OpenCost's cost multiplied by one factor for the month:

```text
factor = machines on the bill x measured days / days of the period
         / OpenCost's cost of the whole cluster on the measured days
```

- The machines on the bill are the charges of the AWS service
  `Amazon Elastic Compute Cloud - Compute`. The bill of a closed month is read as
  one total, so the measured days take an average day of it.
- In the month in progress, the factor compares only the measured days that have
  machines on the bill, without the last one, which can be partial. Until there
  is one, the lines keep OpenCost's price. AWS can still
  add charges in the first days after a month closes, and the lines follow them.
- The cost of the whole cluster is OpenCost's total: the machines, idle capacity
  included, and what OpenCost adds for volumes, load balancers and network. A
  cluster with large volumes gets a lower factor.
- The factor is never above 1, so the lines never go above OpenCost's price.
- With any other `costMetric`, `UnblendedCost` (the default) included, the lines
  keep OpenCost's price. Those metrics put the fee of a Savings Plan outside the
  machines, so a machine that the plan covers would look free.
- The lines also keep OpenCost's price when the bill has no EC2 machine, as with
  Fargate or machines billed in another account.
- Every EC2 machine on the bill counts as a machine of the cluster. If the nodes
  are billed elsewhere and the account runs a few other machines, the factor is
  too low: keep another `costMetric` there.

The factor moves cost between these lines and the unassigned cost. The bill total
and the shares of the cluster's capacity do not depend on it.

## Limits of the database line

The database line is made for one PostgreSQL server that the apps share:

- Every RDS charge of `costExplorer.linkedAccountId`, or of the whole bill when
  that key is unset, is split among the databases of that server.
- Only the usage types with `InstanceUsage` in the name count as the cost of the
  server. Every other RDS charge is split by the size of the databases. A Multi-AZ
  instance may be billed under another usage type, and then its cost is split by
  size too.
- `usage.databaseVcpus` is the number of vCPUs of that one server.
- The load and the size come from two metrics of postgres_exporter:
  `pg_stat_activity_count` and `pg_database_size_bytes`.

Several database servers, Aurora Serverless and other engines, such as MySQL, are
not supported. With `usage.databaseVcpus` unset, the database line shows as not
measured, and the RDS charges stay unassigned.

## Versions

- Backend 0.16.0 added the cluster routes. The cluster cards need 0.16.0 or later,
  with `baseUrl` set.
- Backend 0.17.0 added `cluster` to the table and the bill route. The frontend
  0.9.0 needs 0.17.0 for the daily chart, the cluster cost of the apps and the AWS
  bill of the configured account.

An older backend does not have these routes.
