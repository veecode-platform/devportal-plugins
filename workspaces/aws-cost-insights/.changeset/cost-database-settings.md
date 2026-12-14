---
'@aws/cost-insights-plugin-for-backstage-backend': minor
---

The database cost is divided by the server's load and by each database's size. Three settings under `aws.costInsights.usage` control it: `databaseVcpus` is the vCPU count of the server that hosts the app databases, and without it the database line is unavailable; `databaseIdle` is `share` to divide the server's unused capacity among apps, or `platform` (the default) to leave it in Unassigned; `databaseMetricSelector` holds the label matchers that select the database load metric, such as `job="name"`. The per-app route no longer returns the server's totals to an app owner, only the app's own share.
