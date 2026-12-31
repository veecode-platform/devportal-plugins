# platform-value

The frontend of the platform value plugins. It adds the **Adoption Insights**
page to VeeCode DevPortal. The Value tab of the page shows four pillars. Each
pillar has one headline number:

- **Time saved**: hours of manual work the templates replaced, by each template's
  estimate.
- **Queue avoided**: completed template runs that count in the period.
- **Loss avoided**: what the connected sources measure as loss avoided.
- **Adoption**: use of the platform in the period, as the measures count it.

A value that cannot be read never shows as zero. The page shows the reason
instead, such as **Not collected** or **Source not connected**. See
[Missing values](#missing-values).

## What the page shows

The page has two tabs:

- **Adoption** embeds Red Hat's Adoption Insights page. It needs the Adoption
  Insights plugins to be installed and enabled. Without them, the tab says that
  Adoption Insights is not available.
- **Value** shows the pillar cards, the trend, how each figure is calculated, the
  detail by pillar, the sources, and the collection status.

Select 7, 28 (default), or 90 days in the **Period** list in the header. The line
under the header shows the number of days and the first and last day of the
period.

While a new period or a refresh loads, the page keeps the last values under a
progress bar. If the read fails, an alert says that the values could not be
refreshed, with the error. Select **Try again** to read again.

Reading the Value tab needs the `platform-value.read` permission. Without it, the
page says that permission is required.

### Pillar cards

The cards appear in this order: time saved, queue avoided, loss avoided, and
adoption. Each card shows:

- The pillar name and its definition. When the headline of **Time saved** or
  **Queue avoided** is not its default measure (`time-saved` or `template-runs`),
  the description of that measure takes the place of the definition. A measure
  without a description shows none.
- The headline value, with a chip that reads **Measured** or **Estimated**.
- A change line, such as "↑ 37% vs previous period". The line compares the period
  with the same number of days just before it. Today is left out, because it is
  still running. Hover over the line to see both periods. When no comparison is
  possible, the line reads **No comparison**, and the tooltip gives the reason.
  When the previous value is zero, the change shows in the measure's unit instead
  of a percentage.
- A small trend line with no axes.
- Up to two supporting measures, in the order they are configured.

Select a card to show its trend and its calculation. A pillar with no connected
source shows **Source not connected**, with a line that says how to connect one.

### Trend

The trend card shows the headline of the selected pillar. It has one tab for each
pillar. A period of up to 14 days shows one bar per day. Longer periods show one
bar per week. Weeks run from Monday to Sunday, and the first and last week are cut
at the edges of the period. The title names the measure and the bucket, such as
**Time saved per week**.

A dashed bar is partial. It covers a week that the period cuts, a week or day that
holds today, or a week with some days not collected. A bucket with no collection
has no bar. It is never a bar at zero.

Select **Show as table** to see the same buckets as a table. The table has the
columns **Period**, **Value**, and **Note**. A bucket with no collection shows
**Not collected** in the value column. The note says why a bucket is partial, such
as **Still running** or "3 of 7 days collected". Hovering over a bucket in the chart
shows the same notes in a tooltip.

### How it is calculated

This card explains the figures of the selected pillar. It starts with the headline.
Then it lists the supporting and other measures of the pillar.

For the headline **Time saved** or **Runs**, the card has four parts: **What
counts**, **What is included**, **What is left out**, and **Where it comes from**.
**What is left out** names the excluded groups and users from
`platformValue.timeSaved`, and it names failed and cancelled runs. When the config
excludes no group and no user, that part names only the failed and cancelled runs.

Other measures show their description. A configured measure shows the title and
description that its admin wrote. Then one line gives its source and aggregation,
such as "Prometheus, combined per period by sum".

### Detail by pillar

This section shows one block for each pillar, whichever card is selected. A
template is named by its title, or by its ref when it has no title.

- For a headline of **Time saved** or **Runs**, the block has one row per template.
  The time saved table shows the estimate per run, where the estimate comes from,
  the runs, the runs with an estimate, and the hours. The hours add up to the total
  row. A template with no estimate shows **No estimate**. A template whose estimate
  has no recorded source shows **Not recorded**. A source that ends with "(filled in
  later, from the template's current estimate)" belongs to a run that took its
  estimate after it had started.
- The queue table shows the runs and the **Median time to ready** of each template.
  The total row shows the runs and, when the pillar has it, the median of all runs.
  The total does not add up the template medians, because a sum of medians is not
  a median.
- Other pillars list their measures, with the value, the type, and the source.
- A pillar with no connected source shows **Source not connected**.
- When no template run counts in the period, the table says so.

### Sources

The **Sources** table has one row for each source: **Template runs**,
**Prometheus**, and **Loki**. Its columns are:

- **State**: **Up to date**, **Late**, **Failing**, **Never collected**, or **Not
  configured**. A late source has a last success older than twice the collection
  interval. A failing source shows the error of its last collection under its
  state. The error text comes from the source, so the page does not translate it.
- **Last success**: when the source last succeeded.
- **Covered from**: the first day of the coverage that holds the latest successful
  collection. Days outside the covered intervals have no data from this source.
- **Measures**: the measures that read the source.

### Collection status

The collection status sits beside the period line. It has three parts:

- A chip with the state of the collection as a whole: **Collection up to date**,
  **Collection late**, **Collection failing**, or **Not collected yet**. The state
  is the worst state of the configured sources, in the order failing, late, never
  collected, and then up to date.
- A line with the time of the last successful collection and the number of
  connected sources.
- A **Collect now** button.

Select **Collect now** to start a collection. While it runs, the button reads
**Collecting…**. The page checks the collection status every three seconds. When
every connected source records a new run, the page reloads the values. If a
collection is already running, the page waits for it. After two minutes, the page
says that the collection is still running, and that the next reload shows the
result. A start that fails shows the reason.

### Missing values

A value that cannot be read never shows as 0. Each reason has its own text. The
cards, the trend, and the tables use the same texts.

| Text                     | Meaning                                                                 |
| ------------------------ | ----------------------------------------------------------------------- |
| **Not collected**        | No collection covers the day yet, or the day is not over.               |
| **Source not connected** | The measure reads a source that is not configured.                      |
| **No runs**              | The days were collected, but no run counts. A median has no value then. |
| **No estimate**          | Runs count, but none has a time estimate.                               |
| **No value returned**    | The source answered without a number.                                   |
| **Could not read**       | The source reported an error.                                           |

### Language

The page has English and Portuguese (Brazil) texts. The English texts are in
[`src/translations/ref.ts`](./src/translations/ref.ts), and the Portuguese texts
are in [`src/translations/pt.ts`](./src/translations/pt.ts). Numbers and dates
follow the language. English uses `en-US` for numbers and `en-GB` for dates.
Portuguese uses `pt-BR` for both.

To show the page in Portuguese, take these steps:

1. Register the translations on the plugin with `translationResources`. The
   workspace [`dynamic-plugins.yaml`](../../dynamic-plugins.yaml) does this with
   `platformValueTranslations`.
2. List `pt` in `i18n.locales`. The workspace sets `locales: [en, pt]` and
   `defaultLocale: en`.
3. Open **Settings** and pick Portuguese as the language.

## Route and menu

The page is served at `/adoption-insights`. Route and menu entries are configured
in the workspace [`dynamic-plugins.yaml`](../../dynamic-plugins.yaml):

- The dynamic route `/adoption-insights` renders `PlatformValuePage`.
- The menu item **Adoption Insights** sits under Administration.

Keep a route for Red Hat's Adoption Insights page registered, even without a menu
item. The Adoption tab embeds that page, and Backstage does not render a routable
page whose route it never saw. The workspace configuration keeps it registered
under `/_embedded/adoption-insights`.

The static development app is in [`dev/`](./dev), and the workspace app registers
the same route in [`packages/app/src/App.tsx`](../../packages/app/src/App.tsx).

## Develop

Run the development app from this folder:

```sh
yarn start
```

Then open `http://localhost:3000/adoption-insights`. The development app needs the
backend running to show values.

Run the unit tests and the linter:

```sh
CI=true yarn test --watchAll=false
yarn lint
```

The backend reads its measures and sources from the `platformValue`
configuration. Its schema is in
[`plugins/platform-value-backend/config.d.ts`](../platform-value-backend/config.d.ts).

## New frontend system (NFS)

The package root has a default export with the plugin `platform-value`: the page
(`page:platform-value`, at `/adoption-insights`) and its API client. The named export
`platformValueTranslationsModule`, also the default export of `./translations`, carries the translations.

The new frontend system has no Scalprum, so the page cannot load Red Hat's page by
module name. Attach that page to the Adoption tab in `app-config` instead:

```yaml
app:
  extensions:
    - page:adoption-insights:
        attachTo:
          id: page:platform-value
          input: adoption
```

Without this, both pages claim the path `/adoption-insights` when Adoption Insights is
installed. Without Adoption Insights, the tab says that it is not available.

Red Hat's page is enabled only for users who have the `adoption-insights.events.read`
permission (its `page:adoption-insights` extension declares
`if: { permissions: { $contains: adoption-insights.events.read } }`). When the
permission framework is on and the user does not have it, the page is left out, so
nothing reaches the Adoption tab and it says that Adoption Insights is not available.
Grant the permission to the roles that should see the tab, for example in the RBAC
policy file:

```csv
p, role:default/admin, adoption-insights.events.read, read, allow
```

The Value tab needs `platform-value.read` in the same way:

```csv
p, role:default/admin, platform-value.read, read, allow
```

With the permission framework off (`permission.enabled: false`), every user sees both
tabs.
