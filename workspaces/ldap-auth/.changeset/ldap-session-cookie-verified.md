---
'@veecode-platform/backstage-plugin-ldap-auth-backend': minor
---

The portal restores a session from its cookie only when the auth backend issued the token in it, the token has not expired, and the session has not been logged out or refreshed since. Password login does not depend on the cookie: an invalid or expired cookie is ignored when a username and password are sent.

If you create the provider yourself, with `ldap.create()` or `new ProviderLdapAuthProvider()`, pass `auth: coreServices.auth`. Without it, password login keeps working and session cookies are refused; `ldap.create()` also says so in the log at startup.

A session ends when its token expires, also with a token validator created with `increaseTokenExpireMs`. For longer sessions, set `auth.backstageTokenExpiration`, which Backstage accepts up to 24 hours.
