---
'@aws/cost-insights-plugin-for-backstage-backend': minor
---

The cost per app no longer reads a whole month from OpenCost and Thanos when a report is asked for. With `opencost.baseUrl` and `thanos.baseUrl` set, the plugin keeps one row per closed UTC day in its own database (table `cost_per_app_days`, created by a migration in `migrations/`), and a scheduled task, `cost-per-app-usage-days`, reads each missing day of the last 28 every hour, one day and one call at a time. A month is the sum of its stored days plus the bill, so the report answers in about the time of the database read and the Cost Explorer call. A day keeps its numbers after Thanos drops the raw data.

A day is stored only when OpenCost answers both without and with shared idle. A row records the version and the settings it was read with (label key, environments, database selector, storage class); after a settings change, the days still in Thanos are read again and older ones drop out of the report instead of mixing. A call that does not answer in 2 minutes fails the day, and a run the scheduler cancels stops before the next day.

An open month covers the days up to yesterday. The report and both routes carry `coverage`: the days of the period, and the days with cluster, database and file data. Without any cluster day, an app's cluster, idle, platform services and shared AWS lines, and the unassigned total, are unavailable instead of zero. The database size and server split use the days with database data, and the file split the days with volume data. Thanos queries ask for `partial_response=false`.

The `/v1/cost-per-app` routes are no longer kept in the response cache, so a new day shows up within the hour; the month's Cost Explorer bill is cached instead, with the same `cache` settings. `createCostPerAppSourceFromConfig` now takes the `database`, `scheduler`, `logger` and `cache` services. Without the OpenCost and Thanos URLs, the plugin opens no database and schedules nothing.
