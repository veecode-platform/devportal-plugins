---
'@veecode-platform/plugin-scaffolder-backend-module-kong': patch
---

The deck actions (`veecode:kong:deck:generate`, `:sync` and `:ping`) check the values that reach the command line:

- `deckFlags` takes one line. A line break at the end, such as the one a YAML block leaves, is ignored. A template that
  splits `deckFlags` over several lines must put them on one line, or use the YAML folded style (`>`).
- `kongAddr` takes one address without white space. Extra options go in `deckFlags`.
- With `kongInstance`, `deckFlags` no longer accepts the options that set the address or the headers: `--kong-addr`,
  `--headers`, `--kong-admin-token`, `--config` and `--konnect-*`. It does not accept braces either. The registered
  instance provides both values. A template that needs its own uses `kongAddr` instead of `kongInstance`.
