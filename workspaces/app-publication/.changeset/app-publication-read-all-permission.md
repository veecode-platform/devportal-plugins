---
'@veecode-platform/plugin-scaffolder-backend-module-app-publication': minor
---

Add the permission `app-publication.read.all`. With the permission framework on, a caller who holds it reads the publication of any app through `get-app-status` and `wait-for-app-publication`. Without it, only the app's owner reads, as before.
