---
'@veecode-platform/plugin-scaffolder-backend-module-app-publication': patch
---

When a published app has no address link in its catalog entry, `wait-for-app-publication` says that the catalog entry lists no address. The answer draws no conclusion about what the app is made of. The links it reads are the System's `metadata.links` whose `type` is `appPublication.addressLinkType` (`app-address` by default).
