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
card says how many days count.

## PDR-003: Time saved is an estimate taken from the template and frozen per run

**Status:** Accepted

**Context:** No system records how long the manual work behind a template used to take. A number someone types once
per template is the honest source, and it must not rewrite history when it changes.

**Decision:** A template declares `veecode.io/time-saved` as an ISO 8601 duration and, optionally,
`veecode.io/time-saved-source` saying where the number comes from. A run counts when it completed and its author is
not in an excluded group or list. The estimate comes from the template as it was when the run started, else from
the catalog, and is stored with the run the first time the run is collected.

**Consequences:** The figure is labelled "Estimated" everywhere. Changing an estimate affects only runs not yet
collected. Failed runs and runs by the platform team never count.

## PDR-004: The plugin keeps one reading per day in its own tables

**Status:** Accepted

**Context:** Metrics and log stores keep data for weeks; the value figures must cover a year or more.

**Decision:** A scheduled task collects every day. Template runs come from the scaffolder API with the plugin's own
service token, and every collection reads the last `backfillDays` days: runs already stored skip their event lookup,
and run events are read only for finished runs, because the events endpoint waits 30 seconds on a run without events.
Query measures are evaluated at the end of each finished day and must return one number; each collection reads the
last `lookbackDays` days plus every older day of the window without a good reading, so an outage is retried. Each
source records the first day a successful collection covered, and a day before it reads as no data.

**Consequences:** History starts at the first collection and, for query measures, at the source's retention. A
deleted scaffolder task stays in the plugin's tables. A scaffolder with more than 20,000 tasks inside the window fails
the collection with a message to lower `backfillDays`. Anyone who can read the page can start a collection; the
scheduler runs one at a time.
