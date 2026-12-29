---
'@veecode-platform/backstage-plugin-ldap-auth-backend': patch
---

The package has a configuration schema that declares `ldapAuthenticationOptions.adminPassword` as a secret. Backstage hides its value in the logs and in `backstage-cli config:print`. No other key is declared, so a configuration that works today stays valid.
