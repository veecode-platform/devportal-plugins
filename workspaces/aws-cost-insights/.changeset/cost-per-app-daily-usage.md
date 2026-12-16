---
'@aws/cost-insights-plugin-for-backstage-backend': minor
---

The cost per app no longer reads a whole month from OpenCost and Thanos when a report is asked for. With `opencost.baseUrl` and `thanos.baseUrl` set, the plugin keeps one row per closed UTC day in its own database (table `cost_per_app_days`, created by a migration in `migrations/`), and a scheduled task, `cost-per-app-usage-days`, reads each missing day of the last 28 every hour, one day and one call at a time. A month is the sum of its stored days plus the bill, so the report answers in about the time of the Cost Explorer call. A day keeps its numbers after Thanos drops the raw data.

An open month covers the days up to yesterday. The report and both routes carry `coverage`, the days with cluster data out of the days of the period; a day without OpenCost data is not stored and does not count as zero. Without any measured day, an app's cluster, idle, platform services and shared AWS lines are unavailable instead of zero. Thanos queries ask for `partial_response=false`, so a day is never stored from a partial answer. `createCostPerAppSourceFromConfig` now takes the `database`, `scheduler` and `logger` services. Without the OpenCost and Thanos URLs, the plugin opens no database and schedules nothing.
