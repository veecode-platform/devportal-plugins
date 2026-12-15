import { SchedulerServiceTaskScheduleDefinitionConfig } from '@backstage/backend-plugin-api';

export interface Config {
  /** Platform value: daily readings of what the platform saves and who uses it. */
  platformValue?: {
    /**
     * IANA time zone that decides which day a run or a reading belongs to.
     * @default "UTC"
     */
    timeZone?: string;

    /**
     * When collection runs. Every run reads template runs for the last
     * `backfillDays` days and recomputes query measures for the last `lookbackDays`.
     * @default { frequency: { hours: 24 }, timeout: { minutes: 30 }, initialDelay: { minutes: 1 } }
     */
    schedule?: SchedulerServiceTaskScheduleDefinitionConfig;

    /**
     * Days of query measures recomputed on every run, so a metric that arrives
     * late is picked up.
     * @default 7
     */
    lookbackDays?: number;

    /**
     * Days of template runs read on every run. Query days in this window that
     * have no data, or whose last read failed, are read again on every run.
     * Query sources can only go back as far as their own retention.
     * @default 90
     */
    backfillDays?: number;

    /** Rules for the time saved by template runs. */
    timeSaved?: {
      /** Runs started by members of these groups (entity refs) never count. */
      excludedGroups?: string[];
      /** Runs started by these users (entity refs) never count. */
      excludedUsers?: string[];
    };

    /** Prometheus-compatible and Loki query endpoints for query measures. */
    sources?: {
      prometheus?: {
        /** Base URL of a Prometheus-compatible HTTP API, such as Thanos Query. */
        baseUrl: string;
        /**
         * Extra request headers. Every value is secret.
         * @deepVisibility secret
         */
        headers?: { [name: string]: string };
      };
      loki?: {
        /** Base URL of the Loki HTTP API. */
        baseUrl: string;
        /**
         * Extra request headers, such as X-Scope-OrgID. Every value is secret.
         * @deepVisibility secret
         */
        headers?: { [name: string]: string };
      };
    };

    /**
     * Measures read with a query once per day. The query is evaluated at the
     * end of each day and must return one number; write the window into it,
     * for example `sum(increase(http_requests_total[1d]))`.
     */
    measures?: Array<{
      /** Stable identifier; renaming it starts a new history. */
      id: string;
      title: string;
      description?: string;
      category: 'time-saved' | 'queue-avoided' | 'loss-avoided' | 'adoption';
      unit: 'hours' | 'minutes' | 'count' | 'people' | 'percent' | 'usd';
      source: 'prometheus' | 'loki';
      query: string;
      /**
       * How the daily values combine for a period.
       * @default "sum"
       */
      aggregation?: 'sum' | 'avg' | 'max' | 'last';
    }>;

    /**
     * The measure shown in each category's headline card. Without one, the
     * first measure of the category is shown.
     */
    headlines?: {
      'time-saved'?: string;
      'queue-avoided'?: string;
      'loss-avoided'?: string;
      adoption?: string;
    };
  };
}
