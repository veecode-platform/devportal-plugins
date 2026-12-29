---
'@veecode-platform/backstage-plugin-kong-service-manager-backend': patch
---

A promotion is ended as a teardown for a missing `catalog-info.yaml` only when the repository had that file at its root
when the promotion was opened. Services whose catalog file is elsewhere, as in a monorepo, keep their plugin and their
merge request.

Promotions that are already open when you upgrade have no record of the file. If one of those services is unregistered
before its merge request is merged, close the merge request by hand. Archived and deleted projects still end their
promotions.
