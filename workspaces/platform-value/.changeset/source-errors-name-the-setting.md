---
'@veecode-platform/backstage-plugin-platform-value-backend': patch
---

The error of a source, on the Value tab, in the database and in the log, never has the user or password of an address. When the `baseUrl` of a source carries a user or a password, or a header is not valid, the error names the setting to fix and leaves its value out.

A source takes its credentials in `platformValue.sources.<source>.headers`, for example in an `Authorization` header, and not in `baseUrl`.
