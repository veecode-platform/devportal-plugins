---
'@veecode-platform/plugin-scaffolder-backend-module-kong': minor
---

The tag that `veecode:kong:deck:sync` selects when a template gives no `deckTag` is now a setting:
`scaffolder.actions.veecode.kong.deck.defaultSyncTag`. Without it the tag is still `veecode-default`, and
`deckTag: ''` still selects no tag. The task log shows the tag in use.
