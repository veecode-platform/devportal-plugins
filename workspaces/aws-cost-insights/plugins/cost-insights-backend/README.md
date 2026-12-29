# Cost Insights AWS plugin for Backstage - Backend

This is a backend plugin package for Backstage related to Cost Insights for AWS.

## Cluster cost

The backend reads OpenCost at `aws.costInsights.opencost.baseUrl`, and answers two routes:

- `GET /v1/cluster-cost/yesterday`: the cluster's spend and efficiency of yesterday.
- `GET /v1/cluster-cost/entity/:namespace/:kind/:name`: the 7-day cost of one entity.

Both need the cost read permission. The `baseUrl` also feeds the two cluster cost cards, which show as turned off without it.
