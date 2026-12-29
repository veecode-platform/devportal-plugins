---
'@veecode-platform/backstage-plugin-ldap-auth-backend': minor
---

Session cookies are now checked with the auth backend's signing keys before a session is restored. A cookie is accepted only when the auth backend issued it, its token has not expired, and the session has not been logged out or refreshed since. Password login no longer depends on the cookie: an invalid or expired cookie is ignored when a username and password are sent.

If you create the provider yourself, with `ldap.create()` or `new ProviderLdapAuthProvider()`, pass `auth: coreServices.auth`. Without it, password login keeps working and session cookies are refused; `ldap.create()` also says so in the log at startup.
