# platform-value

The frontend of the platform value plugins. It adds the **Adoption Insights**
page to VeeCode DevPortal. The page answers four questions with daily readings:

- **Time saved** (estimated): hours saved by completed template runs.
- **Queue avoided** (measured): work that did not wait in a queue, such as template runs.
- **Loss avoided** (measured): money or incidents the platform kept from being lost.
- **Adoption** (measured): how many people use the platform.

A value that could not be collected shows **No data** with the reason. It is never
shown as zero.

## What the page shows

The page has two tabs:

- **Adoption** embeds Red Hat's Adoption Insights page. It needs the Adoption
  Insights plugins to be installed and enabled.
- **Value** shows the four headline cards, the template runs per day chart, and a
  table of every measure. It also shows when each source was last collected and the
  first day its data covers, with a **Collect now** button. Select 7, 28 (default),
  or 90 days in the header.

Select a card or a row to see the detail:

- Time saved shows the rule, the excluded groups, the total for the period (or why
  it has none), the estimate for each template, and every run with the reason it did
  or did not count.
- Other measures show their description, source, type, and each day's value.

Reading the Value tab needs the `platform-value.read` permission. Without it, the
page says that permission is required.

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

The backend reads its measures and sources from the `platformValue` configuration.
Its schema is in
[`plugins/platform-value-backend/config.d.ts`](../platform-value-backend/config.d.ts).
