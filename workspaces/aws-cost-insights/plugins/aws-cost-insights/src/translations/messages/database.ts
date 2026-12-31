export const databaseMessages = {
  databaseCost: {
    owner: {
      server: 'Server',
      serverDetail:
        "Your app averaged {{sessions}} active sessions, {{share}} of the server's capacity.",
      data: 'Data',
      dataSize: "Your app's database: {{size}}.",
      changes:
        'This amount depends on the app’s part of the server’s load and of the stored data.',
    },
    admin: {
      title: 'Shared database',
      hint: 'Server and data',
      instanceCost: 'Server cost',
      dataCost: 'Storage, backups and I/O',
      barLabel: "How the server's cost was used in the month",
      barCaption:
        'The percentages are of the server cost. Storage, backups and I/O are not in them.',
      otherDatabases: 'Other databases',
      idle: 'Idle',
      columns: {
        app: 'App',
        sessions: 'Active sessions',
        share: 'Share of server',
        size: 'Size',
        server: 'Server',
        data: 'Data',
      },
      idleRule: {
        share:
          'Idle capacity is divided among the apps in proportion to their use of the server.',
        platform: 'Idle capacity is not charged to any app.',
      },
      notMeasured: 'The shared server was not measured this month.',
    },
  },
};
