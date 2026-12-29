---
'@veecode-platform/backstage-plugin-ldap-auth': minor
---

The login form accepts any username and password that are not empty, and sends them as typed. Short usernames and passwords with spaces work, and the LDAP server decides whether they are valid.

To restrict what the form accepts, pass `validateUsername` and `validatePassword` in `options`. The limits that the form had by default were a username of 4 to 40 characters and a password of at least 4, both without spaces.
