---
'@veecode-platform/plugin-scaffolder-backend-module-aws-app-secrets': minor
---

Add the permission `aws-app-secrets.list.all`. With the permission framework on, a caller who holds it lists the declared secret names and their states of any app through `list-app-secrets`. The register and login client actions stay owner-only, and no action returns a secret value.
