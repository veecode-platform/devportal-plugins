export const sharedMessages = {
  costShared: {
    locale: 'en-US',
    monthLabel: 'Month',
    monthInProgress: '{{month}} (in progress)',
    openMonth: 'Month in progress',
    line: {
      clusterDirect: 'Your app in the cluster',
      idle: 'Your share of idle cluster capacity',
      database: 'Database',
      files: 'Files',
    },
    lineHelp: {
      clusterDirect:
        'Cluster cost that OpenCost allocates to the app’s own workloads, at OpenCost’s price or, when the portal reads the amortized bill and it is lower, at the price of the EC2 machines on the bill.',
      idle: 'The part of the cluster’s idle capacity that OpenCost assigns to the app, at OpenCost’s price or, when the portal reads the amortized bill and it is lower, at the price of the EC2 machines on the bill.',
      database:
        'The app’s part of the database server, by the load of its queries, plus its part of the other RDS charges, by the size of its database.',
      files: 'The app’s part of the EFS charges, by the space its files use.',
    },
    group: {
      running: 'Running your app',
      data: 'Your data',
    },
    source: {
      opencost: 'cluster usage',
      awsBill: 'the AWS bill',
      thanos: 'database and file metrics',
    },
    helpButton: 'How {{line}} is calculated',
    unmeasured: 'Not measured this month',
    unmeasuredHelp:
      'This line has no measurement for the month. It is left out, not counted as zero.',
    incomplete: 'Incomplete: {{lines}} not measured',
    coverage:
      'Days measured out of the {{period}} of the period: cluster {{cluster}}, database {{database}}, files {{files}}.',
    databaseHours:
      'Database use was measured in {{measured}} of the {{total}} hours of its days. The other hours take the average.',
    leftOut:
      'Not measured this month: {{lines}}. The total leaves that cost out.',
    sourceError: 'Could not read {{source}} for this month.',
    loading: 'Loading',
    loadError: 'Could not load this section.',
    forbidden:
      'You do not have permission to see AWS costs. Ask an administrator for the cost-insights-aws.cost.read permission.',
    retry: 'Try again',
    delta: {
      same: 'About the same as {{month}}',
      up: '{{amount}} more than {{month}}',
      down: '{{amount}} less than {{month}}',
      none: 'No comparable data for {{month}}',
    },
    breakdown: {
      dayTotal: 'Day total',
      otherOne: '+1 other service',
      otherMany: '+{{count}} other services',
    },
  },
};
