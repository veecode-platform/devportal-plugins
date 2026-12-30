# Agent Guidelines

This repository is a collection of independent Backstage plugin workspaces.

Use the [`devportal-workspace` skill](.agents/skills/devportal-workspace/SKILL.md) before changing files.

Read [CONTRIBUTING.md](CONTRIBUTING.md) for cross-workspace rules and gates.

Use [CONTEXT.md](CONTEXT.md) for vocabulary.

Work in the official order: build and prove in the workspace (proof 1), prove in
`devportal-local` (proof 2), then publish through `export-overlays`. Publishing before
proof 2 is an exception you state in the overlay PR, never the default; see
[CONTRIBUTING.md](CONTRIBUTING.md#the-four-proofs-and-the-official-test-flow).

## Building reusable plugins

Each plugin is a product that any organization can install in its own Backstage portal.
Those organizations are its adopters. A request usually describes one setup: read it as an
example of what adopters need, and build the capability behind it. When a request conflicts
with a guideline below, deliver the version that follows the guideline, and say in your
answer what you changed and why.

- **Configuration carries what varies.** Accounts, clusters, environments, catalog kinds and
  namespaces, repository and pipeline layouts, currencies and links differ between adopters.
  Take them from the catalog entity or from a key declared in `config.d.ts` and documented
  in the README. Look for an existing key first: the right answer to a request is often an
  `app-config` example, with no code change. When the code you touch already fixes one of
  these values, turn it into a key instead of replacing it with another value.
- **A default fits every adopter.** When no value does, leave the key unset, turn off only the
  feature that needs it, and name the missing key in the log and on the screen.
- **Interface text defines.** Labels, help and messages say what a value includes and how it
  is calculated, in every language the plugin ships. A comparison, a cause or a piece of
  advice depends on the data, so it appears only when the code computes it.
- **Actions follow evidence.** The plugin changes or removes something only after reading a
  signal that says so. A missing file, entity or response is an unknown state: keep what is
  there and report it.
- **Access is checked, and secrets stay inside.** Every backend route checks a permission,
  unless it is declared unauthenticated, such as `/health`. Logs, errors and task output
  carry no credentials.
- **Everything published stands alone.** Code, tests, examples, docs, changesets, commits
  and pull requests make sense to a reader who knows only the plugin. Examples use invented
  names, such as `example-org`. The people, companies, systems and figures behind a request
  stay in the conversation.
