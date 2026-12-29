---
'@aws/cost-insights-plugin-for-backstage-backend': minor
'@veecode-platform/plugin-aws-cost-insights': minor
---

The cluster cost cards read their figures through this plugin's backend instead of the Backstage proxy, so a portal can close that proxy. The backend reads OpenCost itself, at `aws.costInsights.opencost.baseUrl`, and answers two new routes:

- `GET /v1/cluster-cost/yesterday` gives the cluster's spend and efficiency of yesterday. It needs the cost read permission.
- `GET /v1/cluster-cost/entity/:namespace/:kind/:name` gives the 7-day cost of one entity. The server reads the namespace or label from the entity, and the browser sends only the entity reference. The cost read permission is needed, except that the owner of an app System can read it when the entity has none of the cost annotations (`backstage.io/kubernetes-namespace`, `backstage.io/kubernetes-id` and `backstage.io/kubernetes-label-selector`). An owner can edit those annotations, so with one of them the row it names is not the owner's to read.

Each read is reduced to the fields the cards show, cached for the UTC day like the other cost sources, and given up after 15 seconds. Without `opencost.baseUrl` the routes answer 503 with the code `opencost-not-configured`, and the cards say the cost is off. The frontend no longer calls the proxy path for OpenCost.
