---
'@veecode-platform/plugin-aws-cost-insights': minor
---

Rebuild the Costs tab of an app around the calendar month. The month card shows the month's total, the database and file share, the change against the previous month in dollars, and the cost groups as one strip. On wide screens the month's itemized bill sits beside that summary, with a share and an amount for each cost line and an explanation for each line. Up to six months of history load only when they are opened. The card appears for every app on the platform cluster, even without an AWS tag. The AWS and in-cluster figures move into a collapsed section, each with its own period. A link with a month parameter opens that month.

App owners see their own app's cost on this tab without the `cost-insights-aws.cost.read` permission: the month card reads `GET /v1/cost-per-app/entity/:namespace/:kind/:name`. The technical section, with the AWS and in-cluster cards, shows only to holders of the permission, and the admin table still requires it. The month card shows only on the app's System entity, not on its Components.
