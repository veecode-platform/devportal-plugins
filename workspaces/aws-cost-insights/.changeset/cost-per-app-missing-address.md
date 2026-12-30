---
'@aws/cost-insights-plugin-for-backstage-backend': minor
'@veecode-platform/plugin-aws-cost-insights': minor
---

The cost per app needs both `aws.costInsights.opencost.baseUrl` and `aws.costInsights.thanos.baseUrl` for its cluster, database and files lines. When only one of them is set, the backend logs a warning at startup that names the other. The cost page names each address that has no value, and the lines that need it.

The database line also needs `aws.costInsights.usage.databaseVcpus`, the number of vCPUs of the database server. When it has no value, the cost page names it, and the backend logs one more warning at startup if either address is set.
