---
'@veecode-platform/plugin-scaffolder-backend-module-aws-app-secrets': minor
---

Add the permission `aws-app-secrets.list.all` and the key `appSecrets.listAll`, which is off by default. With the key and `permission.enabled` both true, a caller who is not the owner and holds the permission lists the declared secret names and their states of any app through `list-app-secrets`. The register and login client actions stay owner-only, and no action returns a secret value.
