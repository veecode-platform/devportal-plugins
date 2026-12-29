# Cost Insights AWS plugin for Backstage - Backend

This is a backend plugin package for Backstage related to Cost Insights for AWS.

## Cluster cost

The backend reads OpenCost at `aws.costInsights.opencost.baseUrl`, and answers two routes:

- `GET /v1/cluster-cost/yesterday`: the cluster's spend and efficiency of yesterday.
- `GET /v1/cluster-cost/entity/:namespace/:kind/:name`: the 7-day cost of one entity.

Both need the cost read permission, `cost-insights-aws.cost.read`. The `baseUrl` also feeds the two cluster cost cards, which show as turned off without it.

The backend calls OpenCost with no authentication headers, so the address must answer without them. The cards show the figures in US dollars, so OpenCost has to report its costs in USD.

Install this backend, at 0.16.0 or later and with `baseUrl` set, before the frontend 0.8.0. The older backend does not have these routes.
