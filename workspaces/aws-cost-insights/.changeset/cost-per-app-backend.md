---
'@aws/cost-insights-plugin-for-backstage-backend': minor
---

Add per-app cost lines and an admin table of cost per app, reading OpenCost, Cost Explorer and Thanos on the server. The split rules for the database and the shared services are read from the plugin configuration. Error responses are no longer kept in the response cache. The new `aws.costInsights.costExplorer.linkedAccountId` names the linked account whose bill is split among apps, apart from `costExplorer.accountId`, which only picks the credentials; without it the bill is not filtered by account.

An app's owners read its cost at `GET /v1/cost-per-app/entity/:namespace/:kind/:name?month=YYYY-MM` without the `cost-insights-aws.cost.read` permission. The plugin reads the entity from the catalog with the caller's credentials and allows the request when the user, or one of their groups, owns it. The app is the entity's name. The admin table at `GET /v1/cost-per-app` and the other `/v1` routes, including `/v1/entity`, still require the permission. Owner access covers only the app's System entity in the `default` namespace, so an entity of another kind or namespace with the same name gets 403. Without the permission, the response also leaves out the database sessions and capacity share, which would reveal the server's total. `createRouter` now takes the `catalog` and `userInfo` services.
