---
'@veecode-platform/backstage-plugin-app-logs-backend': minor
---

App logs runs on Backstage 1.54.9, for the 4.x line. The configuration and the answer of `get-app-logs` are the same as in 0.1.0.

To turn it on, set `appLogs.loki.baseUrl`, `appLogs.app.location` and `appLogs.app.labels`, and add `app-logs` to the `backend.actions.pluginSources` list that the portal already has. The permission `app-logs.read.all` has effect only with `appLogs.readAll: true` and `permission.enabled: true`.
