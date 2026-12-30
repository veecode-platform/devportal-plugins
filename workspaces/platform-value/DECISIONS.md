# Workspace decisions

## PDR-001: The plugin owns the Adoption Insights page and embeds Red Hat's page unchanged

**Status:** Accepted

**Context:** Adoption Insights (`@red-hat-developer-hub/backstage-plugin-adoption-insights`) shows who uses the
portal, but not what the platform saves. Its page has no place for outside cards. A second menu item would show the
same subject in two places. A fork would turn every upstream release into a rebase, and a patch that opens a mount
point asks upstream for an extension point in a frontend system they are leaving.

**Decision:** The frontend plugin owns the `/adoption-insights` route and its one menu item. The page has two tabs.
The Adoption tab renders `AdoptionInsightsPage` through Scalprum, unchanged (`ADOPTION_INSIGHTS_PAGE` in
`plugins/platform-value/src/components/AdoptionTab`). The Value tab is ours. Adoption Insights keeps a route
registered at another path, with no menu item, because Backstage refuses to render a routable page whose route is
not in the app.

**Consequences:** Adoption Insights is installed and upgraded as published. Its page also opens at its own path.
When an upgrade renames its Scalprum scope, module or export, the Adoption tab shows "not available" instead of
failing the page; check `ADOPTION_INSIGHTS_PAGE` on every upgrade. Moving to the new frontend system replaces this
with a sub-page of the same page.

## PDR-002: A day without data is shown as no data, never as zero

**Status:** Accepted

**Context:** The figures go to people who decide budgets. A zero caused by a source that was down reads as "the
platform saved nothing".

**Decision:** Every daily reading is one of `ok` with a value, `no-data` with a reason, or `error` with a message.
A period combines only the `ok` days and reports how many days had data. A period without any `ok` day is
`no-data`, or the first error.

**Consequences:** The page shows "No data" and the reason. Sums over a period with missing days are partial, and the
card says how many days count. For a built-in measure, the days that count are the covered days whose daily reading is
`ok`, so the card and the daily series agree.

## PDR-003: Time saved is an estimate taken from the template and frozen per run

**Status:** Accepted

**Context:** No system records how long the manual work behind a template used to take. A number someone types once
per template is the honest source, and it must not rewrite history when it changes.

**Decision:** A template declares `veecode.io/time-saved` as an ISO 8601 duration and, optionally,
`veecode.io/time-saved-source` saying where the number comes from. A run counts when it completed and its author is
not in an excluded group or list. The estimate comes from the template as it was when the run started. The current
catalog template supplies it only for a run that has no such copy. The first collection stores the estimate with the
run, or the lack of one, and later collections keep what was stored. Excluded users and groups are stored as full
entity refs.

**Amended 16/12/2026:** A run stored without an estimate takes the current template's estimate on the first later
collection in which the template has one. Its source then ends with `(filled in later, from the template's current
estimate)`, so the figure reads as filled later. The page shows that marker in its own language, also for the runs
stored with it in Portuguese. A run that has an estimate keeps it unchanged. The owner decided to populate history
this way, so runs that never had an estimate count once their template has one, without rewriting any estimate already
recorded.

**Consequences:** The figure is labelled "Estimated" everywhere. Changing an estimate affects the runs started after the
change and the runs collected without one. A run that has an estimate keeps it. A filled run's figure is the estimate of
its template when the run was filled, not when it started. Failed runs and runs by the platform team never count. A ref
of the wrong kind in the excluded lists stops the plugin from starting. When no eligible run in the period has an
estimate, the period total is no data with that reason, even when the other days are real zeros, because a total of 0 h
would read as no time saved; for the same reason the total is not summed from the daily readings.

## PDR-004: The plugin keeps one reading per day in its own tables

**Status:** Accepted

**Context:** Metrics and log stores keep data for weeks; the value figures must cover a year or more.

**Decision:** A scheduled task collects every day. Template runs come from the scaffolder API with the plugin's own
service token, and every collection reads the last `backfillDays` days: runs already stored skip their event lookup,
and run events are read only for finished runs, because the events endpoint waits 30 seconds on a run without events.
Query measures are evaluated at the end of each finished day and must return one number; each collection reads the
last `lookbackDays` days plus every older day of the window without a good reading, so an outage is retried. A failed
or empty re-read keeps the ok reading already stored for its day. Each source keeps the days its successful collections
read as intervals. A day is covered once a collection ran after the day ended, and today is covered as a running count
once a collection has run today. A day outside the intervals reads as no data. Every request to a source times out
after 30 seconds, and an aborted collection stops, stores nothing it read after the abort, and records the error for
its source. An outcome older than the one already stored changes nothing, so a late replica cannot undo a newer
collection. Header values of the query sources are secret.

**Consequences:** History starts at the first collection and, for query measures, at the source's retention. A
deleted scaffolder task stays in the plugin's tables. A scaffolder with more than 20,000 tasks inside the window fails
the collection with a message to lower `backfillDays`. From midnight until the first successful collection of the day,
yesterday and today read as no data, because no collection has run since yesterday ended. Anyone who can read the page
can start a collection; the scheduler runs one at a time.

## PDR-005: One evaluation per window, reason codes, and pillars composed by the backend

**Status:** Accepted. Amends PDR-002 and the default schedule of PDR-004.

**Context:** The Value tab v2 shows, for each of the four pillars, a headline with its change against the previous
period, a weekly trend, up to two supporting numbers, and detail tables that add up to the card. The tab is in English
with a `pt` translation, so the backend cannot send sentences to show. A comparison or a trend point that mixes
collected and uncollected days would read as a change in the platform.

**Decision:** Every number is one evaluation of one measure over one window of days: the period, the two comparison
windows, each trend bucket, and each template's runs. A built-in measure reads the runs on the covered days of the
window; a query measure combines the stored daily readings with its aggregation. An evaluation reports the days the
source read (`collectedDays`), which replaces the count of `ok` days. A missing value carries a code (`not-collected`,
`source-not-configured`, `no-runs`, `no-estimate`, `empty-result`) that the frontend translates; only a source's error
message stays free text. The comparison leaves out today, which is still running: the period without today against the
same number of days just before it, and only when the source read every day of both windows. Trend buckets are
Monday-based weeks, or days for periods of up to 14 days, clipped to the period; a bucket without a read day is blank
and one cut short, holding today or missing days is partial. `platformValue.pillars` binds, per pillar, a headline and
up to two supporting measures of that pillar; the rest of the pillar's measures show only in its detail. A pillar whose
headline reads an unconfigured source, or that has no measure, shows "Source not connected". The backend states each
source as up to date, stale (no success for twice the collection interval, or 36 hours for a cron schedule), failing,
never collected or not configured. The default schedule collects every hour, so yesterday is covered within an hour
of midnight.

**Consequences:** Card, trend, comparison and detail cannot disagree, because they come from the same function over
the same days. A sum measure's buckets and template rows add up to the period value; a median or a distinct count does
not, and the page does not claim it. A 90-day comparison needs 180 days of runs, so it reads "no comparison" until the
plugin has collected that long or `backfillDays` is raised; query measures are also bound by their source's retention.
The change on a card covers one day less than the headline, and the page names both windows. `template-users` counts
people who ran a template and stays under Queue avoided; the Adoption pillar stays "Source not connected" until a Loki
or Prometheus measure of category `adoption` is configured. Queue avoided counts every eligible run, because no
annotation marks the templates that replace a request.

## PDR-006: The excluded people come from the catalog groups and are decided when the work is counted

**Status:** Accepted. Amends PDR-003.

**Context:** Loss avoided and adoption are queries on Thanos, which does not know catalog groups, so their filter on
the namespace owner was a list of names written by hand next to the groups that time saved reads. A list someone must
remember to update drifts, and the pillars would then exclude different people. The owner also decided on 16/12/2026
that a change of membership must not rewrite the past: work counted on a day stays counted.

**Decision:** Each collection reads the members of `excludedGroups` once and uses that set for the runs and for every
query that writes `"$excludedOwners"`, which becomes a case-insensitive regex of the users' names. A run's exclusion is
decided the first time it is stored as completed and kept after that. Query days follow the rule they already had: the
days a collection reads use the set of that collection, and ok days outside the lookback are never re-read. A group
without members, or a placeholder with nobody excluded, is an error instead of a filter that excludes no one.

**Consequences:** Joining or leaving a group changes the counts from that collection on, in every pillar, with no
config change. The last `lookbackDays` days of query measures are recomputed with the current set. Measures that do not
write the placeholder are unaffected, and a catalog outage stops only the runs and the measures that need the set.
