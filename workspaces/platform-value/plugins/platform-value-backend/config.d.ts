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
     * The hourly default covers yesterday within an hour of midnight. A source
     * is stale once its last success is older than twice this interval.
     * @default { frequency: { hours: 1 }, timeout: { minutes: 30 }, initialDelay: { minutes: 1 } }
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

    /**
     * The people whose work never counts. The direct members of the groups are
     * read from the catalog once per collection, for template runs and for
     * every measure query that writes `$excludedOwners`.
     */
    timeSaved?: {
      /**
       * Runs started by direct members of these groups (entity refs) never
       * count. Members of their sub-groups count, unless the sub-group is
       * listed too. A listed group needs at least one direct member.
       */
      excludedGroups?: string[];
      /** Runs started by these users (entity refs) never count. */
      excludedUsers?: string[];
    };

    /** Prometheus-compatible and Loki query endpoints for query measures. */
    sources?: {
      prometheus?: {
        /**
         * Base URL of a Prometheus-compatible HTTP API, such as Thanos Query.
         * Credentials go in `headers`, not here.
         */
        baseUrl: string;
        /**
         * Extra request headers. Every value is secret.
         * @deepVisibility secret
         */
        headers?: { [name: string]: string };
      };
      loki?: {
        /** Base URL of the Loki HTTP API. Credentials go in `headers`, not here. */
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
     * for example `sum(increase(http_requests_total[1d]))`. A quoted
     * `"$excludedOwners"` in a label matcher, such as
     * `owner!~"$excludedOwners"`, is replaced on each collection by a
     * case-insensitive regex of the names of the excluded users.
     */
    measures?: Array<{
      /** Stable identifier; renaming it starts a new history. */
      id: string;
      title: string;
      description?: string;
      category: 'time-saved' | 'queue-avoided' | 'loss-avoided' | 'adoption';
      /**
       * What the number is. `usd` is an amount in US dollars, shown as `US$`.
       * `currency` is an amount in the currency of the `currency` key.
       */
      unit:
        | 'hours'
        | 'minutes'
        | 'count'
        | 'people'
        | 'percent'
        | 'usd'
        | 'currency';
      /**
       * The ISO 4217 code of the amounts the query returns, such as `EUR`.
       * Required when `unit` is `currency`, and not read with another unit.
       */
      currency?: string;
      source: 'prometheus' | 'loki';
      query: string;
      /**
       * How the daily values combine for a period.
       * @default "sum"
       */
      aggregation?: 'sum' | 'avg' | 'max' | 'last';
    }>;

    /**
     * The measures each pillar card shows. A pillar configured here replaces its
     * default whole. `headline` is the measure the card shows large; `supporting`
     * lists up to two more measures of the same pillar. Each id must be a built-in
     * or configured measure of that pillar. A pillar without a headline is shown
     * as not connected.
     *
     * Defaults: time-saved shows `time-saved` with `runs-without-estimate`;
     * queue-avoided shows `template-runs` with `run-duration` and
     * `template-users`; loss-avoided and adoption show their first configured
     * measure, with the next two as supporting.
     */
    pillars?: {
      'time-saved'?: { headline?: string; supporting?: string[] };
      'queue-avoided'?: { headline?: string; supporting?: string[] };
      'loss-avoided'?: { headline?: string; supporting?: string[] };
      adoption?: { headline?: string; supporting?: string[] };
    };
  };
}
