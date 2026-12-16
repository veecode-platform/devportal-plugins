---
'@aws/cost-insights-plugin-for-backstage-backend': minor
---

The cost per app no longer divides the platform among the apps by their cluster weight. The platform namespaces' cluster cost and the bill's shared AWS services become one `platform` line, kept apart from every app and not split among them. An app's cost is only what it consumes: cluster direct, idle, database and files, so the `platformServices` and `sharedAws` lines are gone from each app's amounts and from the owner route. Not assigned is the bill minus the apps and the platform, so the rows and the platform still add up to the bill.

`GET /v1/cost-per-app` gains a top-level `platform` object with `services` and `sharedAws` (each `{ status, amount }`, in dollars) and `total`. `services` is unavailable without cluster data; `total` is null when `services` is.
