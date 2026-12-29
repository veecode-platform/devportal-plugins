---
'@veecode-platform/backstage-plugin-ldap-auth-backend': minor
---

The package exports `defaultLDAPAuthentication` and `defaultCheckUserExists`, so a custom resolver can add a rule and leave the LDAP work to the default. The README examples use them.

The configuration example in the README verifies the certificate of the LDAP server and shows where to set a private CA.
