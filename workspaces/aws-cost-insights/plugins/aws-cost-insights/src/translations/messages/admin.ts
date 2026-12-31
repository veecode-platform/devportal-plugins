export const adminMessages = {
  globalPage: {
    title: 'AWS costs',
    tabs: {
      overview: 'Overview',
      apps: 'Applications',
      infrastructure: 'Cluster and database',
      bill: 'AWS bill',
    },
  },
  adminCost: {
    title: 'Cost per application',
    details: 'Details',
    seeAll: 'See all {{count}}',
    topApps: 'Applications that cost the most',
    otherApps: 'Other {{count}}',
    showFewer: 'Show fewer',
    openApp: 'Open the cost tab of the app',
    ofBill: '{{percent}} of the bill',
    split: {
      title: 'AWS bill for {{month}}',
      barLabel: 'How the bill is split',
      apps: 'Applications',
      appsOne: '1 app',
      appsMany: '{{count}} apps',
      platformHint: 'Shared services',
      idleDatabase: 'Idle database',
      other: 'Other costs',
      otherHelp:
        'The rest of the bill: what is not matched to an app, to the platform or to the idle database.',
    },
    daily: {
      title: 'Cost per day',
      byService: 'By service',
      average: '{{amount}} a day on average.',
      today: 'Today, in gray, is still in progress and out of the average.',
      taxes: 'The chart leaves out {{amount}} of taxes.',
    },
    history: {
      title: 'Last 6 months',
      openMonth: 'In gray, the month in progress.',
    },
    cluster: {
      title: 'Cluster',
      hint: 'Machines and control',
      machines: 'Machines (EC2)',
      machinesHelp:
        'Every EC2 instance on the bill. An instance that is not part of the cluster is counted too.',
      controlPlane: 'Control plane (EKS)',
      barLabel: "How the cluster's capacity was used",
      otherUse: 'Other',
      idle: 'Idle',
      idleHelp:
        'Capacity on the bill that OpenCost did not allocate to any workload. The cost of each app includes a part of it.',
      estimate:
        'The shares are an estimate from what OpenCost measured in the cluster.',
      platformServices: 'Platform service',
      ofCluster: 'Of the cluster',
      notMeasured: 'The use of the cluster was not measured this month.',
    },
    bill: {
      account: 'Account',
      currentAccount: 'Configured account',
      organization: 'Organization (all accounts)',
      group: 'Group {{group}} (tags)',
      total: 'Total',
      services: 'By service',
      taxes: 'Taxes',
      otherServices: 'Other {{count}} services',
      noData: 'No cost in this period.',
      groupsFailed:
        'Could not load your groups, so the account list does not have them.',
      error: 'Could not load the bill: {{error}}',
    },
    incompleteOne: '1 app has unmeasured lines this month.',
    incompleteMany: '{{count}} apps have unmeasured lines this month.',
    leftOut:
      'Not measured this month: {{lines}}. The application totals leave that cost out, and it stays in Unassigned.',
    missingSetting:
      'The setting {{setting}} has no value. Lines that need it: {{lines}}.',
    columns: {
      application: 'Application',
      cluster: 'Cluster',
      total: 'Total',
    },
    line: {
      clusterDirect: 'Used by the app',
      idle: 'Idle capacity',
    },
    platform: 'Platform',
    platformHelp:
      'Platform services and shared AWS services. They are not divided among the apps. Platform services are the cluster cost of the platform’s namespaces, priced like the cluster cost of the apps.',
    unassigned: 'Unassigned',
    unassignedNote:
      '{{amount}} of the bill is not matched to any app or to the platform.',
    unassignedNoteUnmeasured:
      '{{amount}} of the bill is not matched to any app or to the platform. It includes the lines not measured this month: {{lines}}.',
    unassignedExceeds:
      'The cost of the apps and of the platform exceeds the bill by {{amount}}.',
    filterPlaceholder: 'Filter application...',
    shown: '{{shown}} of {{total}} apps',
    noMatch: 'No apps match “{{query}}”',
    clearSearch: 'Clear search',
    noRows: 'No application cost recorded in {{month}}.',
    tableError: 'Could not load the cost per application: {{error}}',
    tableErrorFallback: 'Could not load the cost per application.',
  },
  globalCluster: {
    title: 'In-cluster spend yesterday',
    subtitle:
      "What OpenCost allocated to the cluster's namespaces yesterday, the platform's included, at OpenCost's prices.",
    spend: 'Spend yesterday',
    efficiency: 'Efficiency yesterday',
    error: 'Could not read the in-cluster spend for yesterday.',
    off: 'In-cluster spend is off on this portal, because the backend setting aws.costInsights.opencost.baseUrl has no value.',
    needsPermission:
      'Reading the in-cluster spend needs the cost-insights-aws.cost.read permission.',
  },
};
