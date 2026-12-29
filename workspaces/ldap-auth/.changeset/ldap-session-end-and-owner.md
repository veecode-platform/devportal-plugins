---
'@veecode-platform/backstage-plugin-ldap-auth-backend': patch
---

- A restored session always belongs to the user of its cookie, including the kind and the namespace of the catalog entity.
- Signing out ends a session at once, even one that started in the same second. A new sign-in in that same second ends at the next page reload. The browser cookie is cleared even when the end of the session cannot be recorded.
- Without `adminDn` and `adminPassword`, the portal answers with an error when the user is no longer in the LDAP directory or the search fails, and the login form opens.
- A custom token validator can refuse a session by answering `false`, as well as by throwing.
