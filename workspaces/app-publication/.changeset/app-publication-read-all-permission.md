---
'@veecode-platform/plugin-scaffolder-backend-module-app-publication': minor
---

Add the permission `app-publication.read.all` and the key `appPublication.readAll`, which is off by default. With the key and `permission.enabled` both true, a caller who is not the owner and holds the permission reads the publication of any app through `get-app-status` and `wait-for-app-publication`. Otherwise only the app's owner reads, as before.
