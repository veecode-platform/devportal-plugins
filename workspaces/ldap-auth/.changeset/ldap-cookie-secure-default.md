---
'@veecode-platform/backstage-plugin-ldap-auth-backend': minor
---

The session cookie is marked `Secure` when `backend.baseUrl` starts with `https`. A portal served over plain `http` keeps its cookie as it is, and a value set in `cookies.secure` always wins.

If `backend.baseUrl` starts with `https` but users also open the portal over plain `http`, set `cookies.secure: false` next to `ldapAuthenticationOptions` (under the environment, when you use one). Otherwise those users type the password again on every reload.
