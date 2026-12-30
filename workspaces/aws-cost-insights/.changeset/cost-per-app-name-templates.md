---
'@aws/cost-insights-plugin-for-backstage-backend': minor
'@veecode-platform/plugin-aws-cost-insights': minor
---

Settings say which catalog entity is an app and how its namespaces and databases are named:

- `aws.costInsights.appEntity.kind` and `aws.costInsights.appEntity.namespace`: the entity whose name is the app's name. The default is a `System` in the `default` namespace. The owner route, the Costs tab and the links of the cost page follow it.
- `aws.costInsights.usage.namespaceTemplate`: the default is `{app}-{environment}`.
- `aws.costInsights.usage.databaseTemplate`: the default is `{app}_{environment}`.

With these keys unset, the figures and the stored days stay as they are. A new `databaseTemplate` makes the backend read the last 28 days again; the days before them count as not measured while it is in place.
