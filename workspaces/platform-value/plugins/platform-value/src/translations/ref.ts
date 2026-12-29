import {
  createTranslationRef,
  type TranslationFunction,
  type TranslationRef,
} from '@backstage/core-plugin-api/alpha';

export const platformValueMessages = {
  tabs: {
    adoption: 'Adoption',
    value: 'Value',
  },
  page: {
    title: 'Adoption Insights',
    subtitle: 'What the platform saves, read from the systems',
    periodLabel: 'Period',
    periodOption: 'Last {{days}} days',
    periodLine: 'Last {{days}} days: {{from}} to {{to}}',
    refreshFailed: 'The values could not be refreshed: {{message}}',
    retry: 'Try again',
  },
  permission: {
    title: 'Permission required',
    text: 'Ask an administrator for the {{permission}} permission to see these values.',
  },
  adoptionNotAvailable: {
    title: 'Adoption Insights is not available',
    text: 'This tab shows the Adoption Insights page. Install and enable the Adoption Insights plugins, and keep their route registered, to see it here.',
  },
  collection: {
    label: 'Collection status',
    upToDate: 'Collection up to date',
    stale: 'Collection late',
    failing: 'Collection failing',
    neverCollected: 'Not collected yet',
    line: 'Last collection {{time}}. {{configured}} of {{total}} sources connected.',
    lineWithoutSuccess:
      'No collection has succeeded yet. {{configured}} of {{total}} sources connected.',
    collect: 'Collect now',
    collecting: 'Collecting…',
    startFailed: 'Collection could not start: {{message}}',
    stillRunning:
      'The collection is still running. The page will show it on the next reload.',
    sourceError: '{{source}}: {{message}}',
  },
  pillars: {
    label: 'Pillars',
    timeSaved: {
      title: 'Time saved',
      definition:
        "Hours of manual work the templates replaced, by each template's estimate.",
    },
    queueAvoided: {
      title: 'Queue avoided',
      definition:
        'Requests that became self-service: created in the portal, without a ticket to the platform team.',
    },
    lossAvoided: {
      title: 'Loss avoided',
      definition:
        'Spend and risk the platform prevented, as the connected sources measure them.',
    },
    adoption: {
      title: 'Adoption',
      definition: 'Teams and people that used the platform in the period.',
    },
  },
  measures: {
    timeSaved: {
      label: 'hours saved',
      title: 'Time saved',
      description:
        "Completed runs by people outside the excluded groups, times each template's estimate.",
    },
    templateRuns: {
      label: 'runs without a ticket',
      title: 'Runs',
      description:
        'Completed template runs by people outside the excluded groups.',
    },
    runDuration: {
      label: 'to ready, median',
      title: 'Median time to ready',
      description:
        'Median minutes from starting a run to its completion, over the runs that count.',
    },
    runsWithoutEstimate: {
      label: 'runs without an estimate',
      title: 'Runs without an estimate',
      description:
        'Runs that count whose template had no time estimate, out of all runs that count.',
    },
    templateUsers: {
      label: 'people ran a template',
      title: 'People',
      description:
        'Distinct people who completed a template run, outside the excluded groups. A run without a known person does not count as a person.',
    },
  },
  values: {
    hours: '{{value}} h',
    minutes: '{{value}} min',
    people: '{{value}} people',
    onePerson: '1 person',
    percent: '{{value}}%',
    dollars: 'US$ {{value}}',
    outOf: '{{value}} of {{outOf}}',
    couldNotRead: 'Could not read',
  },
  badge: {
    measured: 'Measured',
    estimated: 'Estimated',
  },
  noData: {
    notCollected: 'Not collected',
    sourceNotConfigured: 'Source not connected',
    noRuns: 'No runs',
    noEstimate: 'No estimate',
    emptyResult: 'No value returned',
  },
  comparison: {
    suffix: 'vs previous period',
    unavailable: 'No comparison',
    rising: '↑ {{value}}',
    falling: '↓ {{value}}',
    level: '{{value}}',
    withSuffix: '{{change}} {{suffix}}',
    currentIncomplete: 'Some days of this period were not collected.',
    previousIncomplete: 'The previous period was not fully collected.',
    noValue: 'One of the periods has no value.',
    windows:
      '{{currentFrom}} to {{currentTo}} against {{previousFrom}} to {{previousTo}}. Today is left out because it is still running.',
  },
  notConnected: {
    value: 'Source not connected',
    noMeasureLossAvoided:
      'No source measures this pillar yet. An administrator connects one by adding a Prometheus or Loki measure with category loss-avoided to platformValue.measures.',
    noMeasureAdoption:
      'No source measures this pillar yet. An administrator connects one by adding a Prometheus or Loki measure with category adoption to platformValue.measures.',
    noMeasureOther: 'No measure is configured for this pillar.',
    sourceNotConfigured:
      'The measures of this pillar read {{sources}}, which is not configured.',
  },
  sourceNames: {
    scaffolder: 'Template runs',
    prometheus: 'Prometheus',
    loki: 'Loki',
  },
  trend: {
    titlePerWeek: '{{measure}} per week',
    titlePerDay: '{{measure}} per day',
    showTable: 'Show as table',
    showChart: 'Show as chart',
    legendWeek:
      'A week cut by the period, still running, or only partly collected is dashed. A week without collection is blank, never zero.',
    legendDay:
      'Today, still running, is dashed. A day without collection is blank, never zero.',
    bucketNotCollected: 'Not collected',
    bucketClipped: 'Week cut by the period',
    bucketInProgress: 'Still running',
    bucketGaps: '{{collected}} of {{days}} days collected',
    sparkline: '{{measure}} trend',
    columns: {
      period: 'Period',
      value: 'Value',
      note: 'Note',
    },
  },
  how: {
    title: 'How it is calculated',
    counts: 'What counts',
    included: 'What is included',
    leftOut: 'What is left out',
    source: 'Where it comes from',
    timeSaved: {
      counts:
        "For each completed run, the hours the template's owner estimated for doing the same work by hand.",
      includes:
        'Runs by people outside the excluded groups, on days a collection covered.',
      excludes:
        'Failed or cancelled runs, and runs by {{groups}}. A template without an estimate shows as No estimate, never as zero hours.',
      excludesNoGroups:
        'Failed or cancelled runs. A template without an estimate shows as No estimate, never as zero hours.',
      source:
        "The portal's scaffolder. The estimate is the template's veecode.io/time-saved annotation, as it was when the run started.",
    },
    templateRuns: {
      counts:
        'Completed template runs. Each one is an environment or service created without a ticket.',
      includes:
        'Every template, run by people outside the excluded groups, on days a collection covered.',
      excludes: 'Failed or cancelled runs, and runs by {{groups}}.',
      excludesNoGroups: 'Failed or cancelled runs.',
      source:
        "The portal's scaffolder. Comparing with the wait of a ticket needs the ticket system, which is not connected.",
    },
    configuredSource: '{{source}}, combined per period by {{aggregation}}.',
    aggregation: {
      sum: 'sum',
      avg: 'average',
      max: 'maximum',
      last: 'last value',
      median: 'median',
      distinct: 'distinct count',
    },
  },
  detail: {
    title: 'Detail by pillar',
    subtitle:
      'The template tables add up to the number on their card. A pillar without templates lists its measures.',
    otherMeasures: 'Other measures',
    otherMeasuresLabel: '{{pillar}}: other measures',
    columns: {
      template: 'Template',
      estimatePerRun: 'Estimate per run',
      estimateSource: 'Where the estimate comes from',
      runs: 'Runs',
      runsWithEstimate: 'Runs with an estimate',
      hours: 'Hours',
      medianToReady: 'Median time to ready',
      measure: 'Measure',
      value: 'Value',
      type: 'Type',
      source: 'Source',
    },
    estimateNotRecorded: 'Not recorded',
    estimateFilledLater:
      "(filled in later, from the template's current estimate)",
    total: 'Total',
    noTemplates: 'No template run counts in this period.',
  },
  sources: {
    title: 'Sources',
    columns: {
      source: 'Source',
      state: 'State',
      lastSuccess: 'Last success',
      coveredFrom: 'Covered from',
      measures: 'Measures',
    },
    states: {
      upToDate: 'Up to date',
      late: 'Late',
      failing: 'Failing',
      neverCollected: 'Never collected',
      notConfigured: 'Not configured',
    },
    empty: '–',
  },
  format: {
    numberLocale: 'en-US',
    dateLocale: 'en-GB',
    range: '{{from}} to {{to}}',
  },
} as const;

export const platformValueTranslationRef = createTranslationRef({
  id: 'plugin.platform-value',
  messages: platformValueMessages,
});

export type ValueTranslate = TranslationFunction<
  MessagesOf<typeof platformValueTranslationRef>
>;

type MessagesOf<TRef> = TRef extends TranslationRef<string, infer TMessages>
  ? TMessages
  : never;
