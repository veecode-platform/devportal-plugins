export interface Config {
  aws?: {
    /** Cost insights settings; the per-app cost keys are declared here. */
    costInsights?: {
      /**
       * The catalog entity that is an app in the cost per app. The name of the
       * entity is the name of the app.
       */
      appEntity?: {
        /**
         * Kind of the entity. Default: System.
         * @visibility frontend
         */
        kind?: string;
        /**
         * Catalog namespace of the entity. Default: default.
         * @visibility frontend
         */
        namespace?: string;
      };
      /**
       * OpenCost, read by the backend for cluster cost per app. Its baseUrl also
       * feeds the two cluster cost cards, which show as turned off without it.
       */
      opencost?: {
        /**
         * Base URL of the OpenCost API, reachable from the backend.
         * @visibility backend
         */
        baseUrl?: string;
        /**
         * Label whose value names the app on each pod.
         * @visibility backend
         */
        labelKey?: string;
        /**
         * Namespaces of the platform itself, such as the ones of the ingress, the monitoring
         * and the operators. Their cost is the platform line, not divided among apps.
         * Default: kube-system.
         * @visibility backend
         */
        platformNamespaces?: string[];
      };
      /**
       * Thanos Query, read by the backend for database and volume usage.
       */
      thanos?: {
        /**
         * Base URL of the Thanos Query API, reachable from the backend.
         * @visibility backend
         */
        baseUrl?: string;
      };
      /** Usage rules for splitting database and file costs. */
      usage?: {
        /**
         * Environments whose databases and namespaces belong to an app:
         * lowercase letters, digits and -. No environment may read as another
         * one next to an app name, as qa-dev and dev do in {app}-{environment}.
         * Default: dev.
         * @visibility backend
         */
        environments?: string[];
        /**
         * How the namespaces of an app are named: {app} and {environment}, once
         * each, with letters, digits, - and _ around them.
         * Default: {app}-{environment}.
         * @visibility backend
         */
        namespaceTemplate?: string;
        /**
         * How the databases of an app are named, written like namespaceTemplate.
         * Default: {app}_{environment}.
         * @visibility backend
         */
        databaseTemplate?: string;
        /**
         * Storage class of the EFS volumes measured per app. Without it the
         * files line is not measured.
         * @visibility backend
         */
        volumeStorageClass?: string;
        /**
         * vCPUs of the database server that hosts the app databases. Without it
         * the database line is unavailable.
         * @visibility backend
         */
        databaseVcpus?: number;
        /**
         * What happens to the database server's unused capacity. "platform" leaves
         * it in Unassigned; "share" divides it among apps by their used server cost.
         * Default: platform.
         * @visibility backend
         */
        databaseIdle?: 'share' | 'platform';
        /**
         * Prometheus label matchers, such as job="name", that limit the database
         * load and size queries to the exporter of the apps' database server.
         * Empty matches every series.
         * @visibility backend
         */
        databaseMetricSelector?: string;
      };
      /** Cost Explorer settings used by the per-app table. */
      costExplorer?: {
        /**
         * AWS service names whose cost is the platform's shared line, not divided among apps.
         * @visibility backend
         */
        sharedServices?: string[];
        /**
         * The linked account whose bill is split among apps, as a quoted 12-digit
         * id. Cost Explorer is still called with the credentials of
         * costExplorer.accountId, often the payer account. Unset applies no
         * linked account filter. Every RDS and EFS charge of the account is
         * split, so keep only the apps' database server and file system in it.
         * @visibility backend
         */
        linkedAccountId?: string;
      };
    };
  };
}
