export const ownerMessages = {
  entityCard: {
    cloudTitle: 'AWS resources with your tags',
    cloudTitleWithPeriod: 'AWS resources with your tags · {{period}}',
    noAnnotationInfo:
      'Cost tracking is not configured for this entity. Add the aws.amazon.com/cost-insights-tags annotation to its catalog-info to enable AWS cost visibility.',
    cloudSubtitleSingle: 'Dedicated billed resources: {{service}}',
    cloudSubtitleMultiple: 'Cloud resources filtered by AWS tags ({{tags}})',
    defaultTagFallback: 'default',
    totalInPeriod: 'Total, {{period}}',
    totalSeries: 'Total',
    dailyAvgFormat: '~${{avg}}/day avg',
    totalCostTab: 'Total cost',
    breakdownTab: 'Breakdown by service',
    noData: 'No cost data found for this entity in the selected period.',
    fetchError: 'Error fetching entity cost data: {{error}}',
    fetchErrorFallback: 'Error fetching entity cost data',
  },
  appCost: {
    title: 'Cost of {{app}}',
    heroClosed: 'in {{month}}',
    heroOpen: 'so far in {{month}}',
    databaseAndFilesLabel: 'Database + files',
    databaseAndFilesHint:
      'Use this amount to compare database and file storage with a managed backend.',
    percentOfTotal: '{{percent}} of the total',
    platformNote:
      'Platform costs (platform services and shared AWS) are kept in their own line in the admin view, not in your app’s cost.',
    columns: {
      share: 'Share',
      amount: 'Amount',
    },
    viewLabel: 'View',
    viewMonth: 'This month',
    viewHistory: 'Last 6 months',
    noCost: 'No cost recorded for {{app}} in {{month}}.',
    monthNotOffered:
      'The link asks for "{{requested}}", which this page does not offer. Showing {{shown}}.',
    technicalTitle: 'Technical details',
    technicalHint:
      'Raw AWS and cluster figures, each with its own period. They do not add up to the month above.',
    historyChartLabel: 'Monthly cost of {{app}} by group',
    historyNoCost: 'No cost',
    historyError: 'Could not load',
    historyIncomplete: 'Incomplete',
  },
  clusterCard: {
    title: 'In-cluster spend · last 7 days',
    subtitle: 'CPU and memory allocated to this app in the platform cluster',
    workloadHeader: 'Workload / Namespace',
    efficiencyHeader: 'Efficiency',
    efficiencyUnmeasured:
      'The cluster did not report efficiency for this app in the last 7 days.',
    errorFetching: 'Unable to load in-cluster spend: {{error}}',
    fetchErrorFallback: 'Could not load in-cluster spend',
    off: 'In-cluster spend is off on this portal, because its source is not configured.',
    needsPermission:
      'Reading the in-cluster spend of this entity needs the cost read permission, because its cost annotations can point at another app.',
  },
  entityClusterCard: {
    cpuCostHeader: 'CPU Cost (7 days)',
    ramCostHeader: 'RAM Cost (7 days)',
    totalHeader: 'Total (7 days)',
    noWorkload:
      'No workload found in the cluster for this identifier in the last 7 days.',
  },
};
