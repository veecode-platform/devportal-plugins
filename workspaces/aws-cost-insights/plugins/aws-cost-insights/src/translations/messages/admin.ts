export const adminMessages = {
  globalPage: {
    title: 'AWS Cost Insights',
    subtitle:
      'AWS cloud infrastructure and platform cluster workload financial overview',
    totalCostTab: 'Total cost',
    breakdownTab: 'Breakdown by service',
    totalPeriodLabel: 'Total Spend ({{period}})',
    dailyAverageLabel: 'Daily Average',
    dailyAvgFormat: '~${{avg}}/day avg',
    totalCostLabel: 'AWS Total Cost',
    dateAxisLabel: 'Date',
    dailyCostTooltip: 'Daily Cost',
    noData: 'No cost data available for the selected period.',
    noGroups: 'You are not assigned to any catalog group with AWS cost tags.',
    teamGroupLabel: 'Team / Group',
    accountLabel: 'AWS Account',
    allAccounts: 'Group view (tags)',
    orgAccounts: 'Organization (all accounts)',
    fetchError: 'Error fetching cost data: {{error}}',
    fetchErrorFallback: 'Error fetching cost data',
    fetchGroupsFallback: 'Error fetching user groups',
    diagnostics: {
      title: 'Diagnostics',
      subtitle:
        'The 90-day AWS bill and yesterday’s in-cluster spend. Each has its own period, so they do not add up to the month above.',
    },
  },
  adminCost: {
    title: 'Cost per application',
    subtitle:
      'What each application cost in the month, its share of the AWS bill, and what no application claims.',
    tiles: {
      bill: 'AWS bill',
      assigned: 'Assigned to apps',
      databaseAndFiles: 'Database + files, all apps',
      cluster: 'Apps in the cluster, estimated',
      ofBill: '{{percent}} of the bill',
    },
    incompleteOne: '1 app has unmeasured lines this month.',
    incompleteMany: '{{count}} apps have unmeasured lines this month.',
    leftOut:
      'Not measured this month: {{lines}}. The application totals leave that cost out, and it stays in Unassigned.',
    columns: {
      application: 'Application',
      cluster: 'Cluster',
      databaseAndFiles: 'Database + files',
      total: 'Total',
    },
    line: {
      clusterDirect: 'App in the cluster',
      idle: 'Idle cluster capacity',
    },
    platform: 'Platform',
    platformHelp:
      'Platform services and shared AWS, kept with the platform instead of divided among apps.',
    expand: 'Show the cost lines of {{app}}',
    collapse: 'Hide the cost lines of {{app}}',
    unassigned: 'Unassigned',
    unassignedNote:
      '{{amount}} of the bill is not matched to any app or to the platform: cluster machine cost the in-cluster estimate does not cover, and AWS services that no line claims.',
    unassignedNoteUnmeasured:
      '{{amount}} of the bill is not matched to any app or to the platform: the lines not measured this month ({{lines}}), cluster machine cost the in-cluster estimate does not cover, and AWS services that no line claims.',
    unassignedExceeds:
      'The in-cluster estimate exceeds the bill by {{amount}}.',
    filterPlaceholder: 'Filter application...',
    shown: '{{shown}} of {{total}} apps',
    noMatch: 'No apps match “{{query}}”',
    clearSearch: 'Clear search',
    noRows: 'No application has cost in {{month}}.',
    tableError: 'Could not load the cost per application: {{error}}',
    tableErrorFallback: 'Could not load the cost per application.',
  },
  globalCluster: {
    title: 'In-cluster spend yesterday',
    subtitle:
      'What the applications used in the platform cluster yesterday. One day, not a month.',
    spend: 'Spend yesterday',
    efficiency: 'Efficiency yesterday',
    error: 'Could not read the in-cluster spend for yesterday.',
    off: 'In-cluster spend is off on this portal, because its source is not configured.',
    needsPermission:
      'Reading the in-cluster spend needs the cost read permission.',
  },
};
