export const databaseMessages = {
  databaseCost: {
    owner: {
      server: 'Server',
      serverDetail:
        "Your app averaged {{sessions}} active sessions, {{share}} of the server's capacity.",
      data: 'Data',
      dataSize: "Your app's database: {{size}}.",
      changes:
        'What changes this amount: slower or more frequent queries raise the server part, and more stored data raises the data part.',
    },
    admin: {
      title: 'Shared database server',
      subtitle:
        "The apps' databases share one server. This is what it cost in the month.",
      instanceCost: 'Server cost',
      dataCost: 'Storage, backups and I/O',
      idleShare: 'Idle share of the month',
      barLabel: "How the server's cost was used in the month",
      barCaption:
        "The bar shows the server cost only. Storage, backups and I/O are split by each database's size.",
      segmentApp: '{{app}}: {{amount}}',
      segmentOther: 'Other databases: {{amount}}',
      segmentIdle: 'Idle: {{amount}}',
      otherDatabases: 'Other databases',
      idle: 'Idle',
      columns: {
        app: 'App',
        sessions: 'Active sessions',
        share: 'Share of server',
        size: 'Size',
        server: 'Server',
        idle: 'Idle',
        data: 'Data',
      },
      idleRule: {
        share:
          'Idle capacity is divided among the apps in proportion to their use of the server.',
        platform: 'Idle capacity is not charged to any app.',
      },
      idleMostly:
        'The server was idle most of the month; a smaller instance class would cost less.',
      notMeasured: 'The shared server was not measured this month.',
    },
  },
};
