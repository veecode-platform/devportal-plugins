export const sharedMessages = {
  costShared: {
    locale: 'en-US',
    monthLabel: 'Month',
    monthInProgress: '{{month}} (in progress)',
    openMonth: 'Month in progress · updates daily',
    soFar: 'so far',
    line: {
      clusterDirect: 'Your app in the cluster',
      idle: 'Your share of idle cluster capacity',
      database: 'Database',
      files: 'Files',
    },
    lineHelp: {
      clusterDirect:
        'Processor, memory and disk that the app’s own containers used in the cluster, priced at what the cluster machines cost.',
      idle: 'Cluster capacity that was paid for but not used, divided among the apps in proportion to what each one uses.',
      database:
        'The time your app’s queries kept the shared database server busy, at the server’s hourly cost, plus disk and backups divided by each app’s database size.',
      files: 'File storage divided by the space each app’s files use.',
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
      'This line had no measurement for the month, so it is left out instead of counted as zero.',
    incomplete: 'Incomplete: {{lines}} not measured',
    coverage:
      'Days measured out of the {{period}} of the period: cluster {{cluster}}, database {{database}}, files {{files}}.',
    databaseHours:
      'Database use was measured in {{measured}} of the {{total}} hours of its days. The other hours take the average.',
    leftOut:
      'Not measured this month: {{lines}}. The total leaves that cost out.',
    sourceError: 'Could not read {{source}} for this month.',
    loadError: 'Could not load this section.',
    retry: 'Try again',
    delta: {
      same: 'About the same as {{month}}',
      up: '{{amount}} more than {{month}}',
      down: '{{amount}} less than {{month}}',
      none: 'No data for {{month}} to compare',
      sameShort: '≈ same as {{month}}',
      upShort: '+{{amount}} vs {{month}}',
      downShort: '−{{amount}} vs {{month}}',
      noneShort: 'no {{month}} data',
    },
    breakdown: {
      dayTotal: 'Day total',
      otherOne: '+1 other service',
      otherMany: '+{{count}} other services',
    },
  },
};
