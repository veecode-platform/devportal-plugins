# platform-value backend

The backend of the `platform-value` plugin. It collects daily readings of what the platform saves and who uses it, stores them in the plugin database, and serves them to the frontend.

## What it collects

The scheduled task `platform-value:collect` runs once an hour by default, and the scheduler runs one collection at a time.

- **Template runs** come from the scaffolder. Each collection reads the last `backfillDays` days. Each run keeps its creator, status, duration, and the estimate that its template declares.
- **Query measures** come from a Prometheus-compatible API or from Loki. Each measure is one query that returns one number, evaluated at the end of each day. Each collection recomputes the last `lookbackDays` days, and also reads each day of the backfill window that has no data yet or whose last read failed. A re-read that fails or finds no data keeps the ok reading already stored for its day.

A run adds time saved when it completed, its creator is not excluded, and its template has a valid estimate. Whether a run is excluded is decided the first time it is stored as completed and stays, so a later change to the excluded groups does not rewrite runs already counted. The first collection stores the estimate of a run, or the lack of one, whether or not the run counts yet. A later change to the template does not change a stored estimate. A run stored without one takes the template's current estimate on the first later collection in which the template has one, and its source then ends with `(filled in later, from the template's current estimate)`. The page shows that marker in its own language.

A value that could not be collected is reported as `no-data` or `error`. It is never reported as zero.

Each request to a source times out after 30 seconds, and so does each catalog call of the template runs. When the scheduler aborts a collection, the collection stops, stores nothing it read after the abort, and records the abort as the error of its source.

A collection can finish after a newer one has run, when the older one stalled past its timeout. The older collection never overwrites what the newer one stored. A stored run stays when a later collection stored it, or when it has finished and the older copy has not. A source's status and coverage stay as they are when a newer collection has already recorded its outcome.

Every configured query source records a run on every collection, even when no measure uses it. A source with no measure has a last run and a last success, but no coverage, so its `coveredFrom` stays absent.

## Configuration

The keys and their types are in [config.d.ts](config.d.ts). Every key lives under `platformValue`:

| Key                                  | Default    | Meaning                                                                                                                                               |
| ------------------------------------ | ---------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| `timeZone`                           | `UTC`      | The IANA time zone that decides which day a run or reading belongs to.                                                                                |
| `lookbackDays`                       | `7`        | Days of query measures recomputed on every run.                                                                                                       |
| `backfillDays`                       | `90`       | Days of template runs read on every run. Query days in this window with no data, or whose last read failed, are read again.                           |
| `schedule`                           | every hour | When the collection runs. A source is stale after twice this interval.                                                                                |
| `timeSaved.excludedUsers`            | none       | User entity refs whose runs never count.                                                                                                              |
| `timeSaved.excludedGroups`           | none       | Group entity refs. Runs started by direct members of these groups never count.                                                                        |
| `sources.prometheus`, `sources.loki` | not set    | Base URL and optional headers of each query source. Credentials go in `headers`, whose values are secret, not in `baseUrl`.                           |
| `measures`                           | none       | Query measures: `id`, `title`, `category`, `unit`, `source`, `query`, and optionally `description`, `currency` (for `unit: currency`), `aggregation`. |
| `pillars`                            | see below  | The headline and supporting measures of each pillar card.                                                                                             |

`pillars` binds each of the four pillars to its measures. Without a `pillars` entry, time saved shows `time-saved` with `runs-without-estimate`; queue avoided shows `template-runs` with `run-duration` and `template-users`; loss avoided and adoption show their first configured measure, with the next two as supporting. A pillar you configure replaces its default whole. Each id must be a built-in or configured measure of that pillar, and startup fails on any other id.

```yaml
platformValue:
  timeZone: America/Sao_Paulo
  timeSaved:
    excludedGroups: [group:default/platform-admins]
  sources:
    prometheus:
      baseUrl: https://prometheus.example.com
  measures:
    - id: ingress-requests
      title: Requests served
      category: queue-avoided
      unit: count
      source: prometheus
      query: sum(increase(http_requests_total[1d]))
```

The allowed values of `category`, `unit`, and `source` are listed in [config.d.ts](config.d.ts). A configured measure is always `measured`.

An amount of money has one of two units. `usd` is an amount in US dollars, shown as `US$`. `currency` is an amount in the currency that the `currency` key names with its ISO 4217 code:

```yaml
- id: idle-spend
  title: Idle spend avoided
  category: loss-avoided
  unit: currency
  currency: EUR
  source: prometheus
  query: sum(increase(idle_spend_avoided_total[1d]))
```

The page writes the amount with the symbol and the decimals of that currency, in the number format of the page language. The plugin does not convert: the query must return amounts in that currency. Startup fails when `unit` is `currency` and `currency` is missing or is not a three-letter code. The unit needs the frontend plugin 0.2.0 or later: the Value tab of an earlier version does not open while a measure uses it.

To change the currency of a measure that already has readings, give it a new `id`, and use that id in `pillars` if the old one is named there. The stored days keep the amounts they were collected with, and the plugin does not convert them.

An `id` must not be blank. It must be unique among the configured measures, and it must not be a built-in id: `time-saved`, `template-runs`, `run-duration`, `runs-without-estimate`, or `template-users`. Startup fails when a rule is broken. Keep an id stable, because renaming it starts a new history.

`aggregation` combines the daily values of a period. `sum` adds them, `avg` takes their mean, `max` takes the largest, and `last` takes the value of the latest day that has one. The default is `sum`. A day without a value is skipped, never counted as zero. When no day has a value, the period shows an error if a day failed. Otherwise it shows the reason of a day with no data, or `not-collected` when no day has a reading. `median` and `distinct` are not configurable. The built-in `run-duration` uses `median`, and `template-users` uses `distinct`.

A measure whose `source` is not configured reports `no-data` with the reason code `source-not-configured`.

Excluded refs are stored in full. A short ref takes the kind and the namespace `default`: `alice` in `excludedUsers` is `user:default/alice`. A ref of the wrong kind, such as `component:x` in `excludedGroups`, stops the plugin from starting.

Each collection reads the direct members of `excludedGroups` from the catalog once and gives the same set to the template runs and to the query measures. The members of a sub-group still count, so list each sub-group that has people. A group without direct members fails the collection, so a renamed group cannot stop excluding anyone without a sign. For the same reason, leave out a parent group that holds only sub-groups. When the catalog cannot be read, the scaffolder source and every query measure that uses `$excludedOwners` record the error for that collection; the other measures are still read.

A query measure excludes the same people by writing `"$excludedOwners"` as a quoted value of a label matcher:

```yaml
query: sum(kube_namespace_labels{label_example_com_owner!~"$excludedOwners"})
```

The plugin replaces it with `(?i)` followed by the names of the excluded users joined by `|`. The name is the part of the entity ref after the last slash, so `user:default/alice` matches the owner `Alice`. Startup fails when the placeholder is not a whole quoted value, or when a measure uses it and nobody is excluded. The past is not re-read when the groups change: like any query change, the new set applies to the days the next collections read, which are the last `lookbackDays` days and the days still without data.

Header values are marked secret in the config schema, so Backstage redacts them.

## Template annotations

- `veecode.io/time-saved` holds the estimated time one run saves, as an ISO 8601 duration. For example, `PT45H` means 45 hours. A value that is not a positive duration adds no time saved.
- `veecode.io/time-saved-source` names where the estimate came from and who owns it. The run stores it as written. A run filled later stores the marker after it, or the marker alone when the template names no source.

The plugin does not read `backstage.io/time-saved`, so Adoption Insights does not show a second, differently counted figure.

## Endpoints

All routes sit under `/api/platform-value`. Every route except `/health` requires a signed-in user with the `platform-value.read` permission. A denied user gets `403`. A request without credentials gets `401`.

| Method and path        | Response                                                                                                                                |
| ---------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /health`          | `{ "status": "ok" }`. No credentials needed.                                                                                            |
| `GET /overview?days=N` | The period, the four pillars with their headline, trend, and supporting measures, the templates, the excluded refs, and the collection. |
| `GET /collection`      | The state of each source and of the collection as a whole.                                                                              |
| `POST /collect`        | Starts a collection now and answers `202`.                                                                                              |

`days` takes an integer from 1 to 366. The default is 28. Any other value returns `400`.

A day is covered when a successful collection ran after the day ended, and it reads `not-collected` otherwise. Today is covered as a running count once a collection has run today. Each source's status includes `coveredFrom`, the first day of the coverage that holds its latest successful collection. Template rows and trend buckets count only the runs of covered days.

A value that cannot be read carries a reason code, such as `not-collected`, `no-runs`, `no-estimate`, or `source-not-configured`. The frontend translates each code. The backend sends no sentences except a source's own error text. That text has no user or password of an address. When a source has credentials in its `baseUrl`, or a header that is not valid, the text names the setting to fix.

`POST /collect` needs the same `platform-value.read` permission as the reads. A collection that is already running cannot be started again: the request is refused with a conflict and starts nothing.

## Permission

`platform-value.read`, exported as `platformValueReadPermission` from `@veecode-platform/backstage-plugin-platform-value-common`.

## Storage

The migration `migrations/20261215000000_init.js` creates four tables: `platform_value_template_run`, `platform_value_daily_reading`, `platform_value_source_status`, and `platform_value_source_coverage`, which holds the coverage intervals of each source. The plugin runs migrations at startup unless the database service skips them.

## Installation

This plugin is installed via the `@veecode-platform/backstage-plugin-platform-value-backend` package. To install it to your backend package, run the following command:

```bash
# From your root directory
yarn --cwd packages/backend add @veecode-platform/backstage-plugin-platform-value-backend
```

Then add the plugin to your backend in `packages/backend/src/index.ts`:

```ts
const backend = createBackend();
// ...
backend.add(
  import('@veecode-platform/backstage-plugin-platform-value-backend'),
);
```

## Development

From this folder, `yarn test` runs the unit tests and `yarn lint` lints the package. `yarn start` runs the standalone development backend.
