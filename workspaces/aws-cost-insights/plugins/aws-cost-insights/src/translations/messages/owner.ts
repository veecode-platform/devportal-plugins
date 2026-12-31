export const ownerMessages = {
  entityCard: {
    cloudTitle: 'AWS resources of this entity',
    noAnnotationInfo:
      'Cost tracking is not configured for this entity. The AWS cost needs the aws.amazon.com/cost-insights-tags or aws.amazon.com/cost-insights-cost-categories annotation, and the cost of an app needs backstage.io/kubernetes-label-selector.',
    cloudSubtitle: 'Filtered by {{tags}}',
    totalInPeriod: 'Total, {{period}}',
    noData: 'No cost data found for this entity in the selected period.',
    fetchError: 'Error fetching entity cost data: {{error}}',
    fetchErrorFallback: 'Error fetching entity cost data',
  },
  appCost: {
    title: 'Cost of {{app}}',
    heroClosed: 'in {{month}}',
    heroOpen: 'so far in {{month}}',
    platformNote:
      'Platform costs (platform services and shared AWS) are kept in their own line in the admin view, not in your app’s cost.',
    columns: {
      share: 'Share',
      amount: 'Amount',
    },
    noCost: 'No cost recorded for {{app}} in {{month}}.',
    monthNotOffered:
      'The link asks for "{{requested}}", which this page does not offer. Showing {{shown}}.',
    historyNoCost: 'No cost',
    historyError: 'Could not load',
    historyIncomplete: 'Incomplete',
    historyIncompleteNote:
      '* The total leaves out a line that the month did not measure.',
    barLabel: 'How the cost of the app is split',
    nothingHere:
      'There is no cost to show for this entity. Its cost needs the cost-insights-aws.cost.read permission.',
  },
  clusterCard: {
    title: 'In-cluster spend · last 7 days',
    subtitle:
      'Cluster cost that OpenCost allocates to this app, at OpenCost’s prices',
    workloadHeader: 'Workload / Namespace',
    efficiencyHeader: 'Efficiency',
    efficiencyUnmeasured:
      'The cluster did not report efficiency for this app in the last 7 days.',
    errorFetching: 'Unable to load in-cluster spend: {{error}}',
    fetchErrorFallback: 'Could not load in-cluster spend',
    off: 'In-cluster spend is off on this portal, because the backend setting aws.costInsights.opencost.baseUrl has no value.',
    needsPermission:
      'Reading the in-cluster spend of this entity needs the cost-insights-aws.cost.read permission.',
  },
  entityClusterCard: {
    cpuCostHeader: 'CPU Cost (7 days)',
    ramCostHeader: 'RAM Cost (7 days)',
    totalHeader: 'Total (7 days)',
    noWorkload:
      'No workload found in the cluster for this identifier in the last 7 days.',
  },
};
