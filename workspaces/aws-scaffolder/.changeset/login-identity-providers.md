---
'@veecode-platform/plugin-scaffolder-backend-module-aws-app-secrets': minor
---

**Breaking:** `appSecrets.login.identityProviders` has no default. A portal that sets `appSecrets.login` lists there the identity providers of its user pool. A portal that relied on the default adds `Google`:

```yaml
appSecrets:
  login:
    identityProviders:
      - Google
```

Without the key, the action `aws:cognito:app-login-client:ensure` refuses to run and its error names the key, also for an app that already has a login client. The backend starts and logs the missing key, and the actions `aws:secrets-manager:app-secret:register` and `list-app-secrets` work.
