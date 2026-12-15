# platform-value backend

The backend of the `platform-value` plugin. It collects daily readings of what the platform saves and who uses it, stores them in the plugin database, and serves them to the frontend.

## What it collects

The scheduled task `platform-value:collect` runs once a day by default, and the scheduler runs one collection at a time.

- **Template runs** come from the scaffolder. Each collection reads the last `backfillDays` days. Each run keeps its creator, status, duration, and the estimate that its template declares.
- **Query measures** come from a Prometheus-compatible API or from Loki. Each measure is one query that returns one number, evaluated at the end of each day. Each collection recomputes the last `lookbackDays` days, and also reads each day of the backfill window that has no data yet or whose last read failed. A re-read that fails or finds no data keeps the ok reading already stored for its day.

A run adds time saved when it completed, its creator is not excluded, and its template has a valid estimate. The first collection stores the estimate of a run, or the lack of one, whether or not the run counts yet. A later change to the template does not change that run, even when the template gains an estimate.

A value that could not be collected is reported as `no-data` or `error`. It is never reported as zero.

Each request to a source times out after 30 seconds, and so does each catalog call of the template runs. When the scheduler aborts a collection, the collection stops, stores nothing it read after the abort, and records the abort as the error of its source.

A collection can finish after a newer one has run, when the older one stalled past its timeout. The older collection never overwrites what the newer one stored. A stored run stays when a later collection stored it, or when it has finished and the older copy has not. A source's status and coverage stay as they are when a newer collection has already recorded its outcome.

Every configured query source records a run on every collection, even when no measure uses it. A source with no measure has a last run and a last success, but no coverage, so its `coveredFrom` stays absent.

## Configuration

The keys and their types are in [config.d.ts](config.d.ts). Every key lives under `platformValue`:

| Key                                  | Default        | Meaning                                                                                                                     |
| ------------------------------------ | -------------- | --------------------------------------------------------------------------------------------------------------------------- |
| `timeZone`                           | `UTC`          | The IANA time zone that decides which day a run or reading belongs to.                                                      |
| `lookbackDays`                       | `7`            | Days of query measures recomputed on every run.                                                                             |
| `backfillDays`                       | `90`           | Days of template runs read on every run. Query days in this window with no data, or whose last read failed, are read again. |
| `schedule`                           | every 24 hours | When the collection runs.                                                                                                   |
| `timeSaved.excludedUsers`            | none           | User entity refs whose runs never count.                                                                                    |
| `timeSaved.excludedGroups`           | none           | Group entity refs. Runs started by members of these groups never count.                                                     |
| `sources.prometheus`, `sources.loki` | not set        | Base URL and optional headers of each query source. Header values are secret.                                               |
| `measures`                           | none           | Query measures: `id`, `title`, `category`, `unit`, `source`, `query`, and `aggregation`.                                    |
| `headlines`                          | see below      | The measure each category card shows.                                                                                       |

The defaults for `headlines` are `time-saved` for time saved, `template-runs` for queue avoided, and the first configured measure of each of the other two categories. Override a category by naming a built-in or configured measure.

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

A measure whose `source` is not configured reports `no-data` with the reason `source not configured`.

Excluded refs are stored in full. A short ref takes the kind and the namespace `default`: `alice` in `excludedUsers` is `user:default/alice`. A ref of the wrong kind, such as `component:x` in `excludedGroups`, stops the plugin from starting.

Header values are marked secret in the config schema, so Backstage redacts them.

## Template annotations

- `veecode.io/time-saved` holds the estimated time one run saves, as an ISO 8601 duration. For example, `PT45H` means 45 hours. A value that is not a positive duration adds no time saved.
- `veecode.io/time-saved-source` names where the estimate came from and who owns it. The run stores it as written.

The plugin does not read `backstage.io/time-saved`, so Adoption Insights does not show a second, differently counted figure.

## Endpoints

All routes sit under `/api/platform-value`. Every route except `/health` requires a signed-in user with the `platform-value.read` permission. A denied user gets `403`. A request without credentials gets `401`.

| Method and path                   | Response                                                                   |
| --------------------------------- | -------------------------------------------------------------------------- |
| `GET /health`                     | `{ "status": "ok" }`. No credentials needed.                               |
| `GET /summary?days=N`             | The period, the headline measures, and each source's status.               |
| `GET /measures/:id/series?days=N` | One measure, one point per day.                                            |
| `GET /time-saved?days=N`          | Time saved as a reading, templates ranked by hours, and runs newest first. |
| `POST /collect`                   | Starts a collection now and answers `202`.                                 |

`days` takes an integer from 1 to 366. The default is 28. Any other value returns `400`.

A day is covered when a successful collection ran after the day ended, and it reads `no-data` otherwise. Today is covered as a running count once a collection has run today. Each source's status includes `coveredFrom`, the first day of the coverage that holds its latest successful collection. The time-saved endpoint lists and ranks only the runs of covered days, so its breakdown adds up to its total.

`daysWithData` in a summary counts the covered days whose daily reading is `ok`, the same readings that `/measures/:id/series` returns.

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
