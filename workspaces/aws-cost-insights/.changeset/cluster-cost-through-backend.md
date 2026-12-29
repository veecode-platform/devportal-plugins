---
'@aws/cost-insights-plugin-for-backstage-backend': minor
'@veecode-platform/plugin-aws-cost-insights': minor
---

The cluster cost cards read their figures through this plugin's backend instead of the Backstage proxy, so a portal can close that proxy. The backend reads OpenCost itself, at `aws.costInsights.opencost.baseUrl`, and answers two new routes:

- `GET /v1/cluster-cost/yesterday` gives the cluster's spend and efficiency of yesterday. It needs the cost read permission.
- `GET /v1/cluster-cost/entity/:namespace/:kind/:name` gives the 7-day cost of one entity. The server reads the namespace or label from the entity, and the browser sends only the entity reference. It needs the cost read permission too.

Each read is reduced to the fields the cards show. With the response cache on, yesterday's read is kept for the cache's default TTL (a day unless configured) and the 7-day read for an hour, so an app published during the day shows within that hour. Concurrent reads of one figure share one OpenCost call, and a read is given up after 45 seconds. Without `opencost.baseUrl` the routes answer 503 with the code `opencost-not-configured`, and the cards say the cost is off. The frontend no longer calls the proxy path for OpenCost.
