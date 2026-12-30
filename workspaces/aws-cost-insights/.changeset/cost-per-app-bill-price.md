---
'@aws/cost-insights-plugin-for-backstage-backend': minor
'@veecode-platform/plugin-aws-cost-insights': minor
---

With `aws.costInsights.costExplorer.costMetric` set to `AmortizedCost` or `NetAmortizedCost`, the cluster lines of the cost per app follow what the bill charged for the EC2 machines, instead of OpenCost's list price. When those machines cost less than the whole cluster does in OpenCost, for example with Savings Plans or Spot, the cost page and the Costs tab change:

- The cluster and idle lines of each app, and the platform services line, go down in the same proportion.
- The unassigned cost goes up by the same amount.
- The bill total and the shares of the cluster's capacity stay as they are.

The report is computed when it is asked for, so past months change too. The lines keep OpenCost's price with any other metric, `UnblendedCost` (the default) included, when the bill has no cost for EC2 machines, or when the machines on the bill cost more than the cluster does in OpenCost.

The in-cluster spend of yesterday and the 7-day cluster cost of an entity keep OpenCost's prices, and their cards now say so.
