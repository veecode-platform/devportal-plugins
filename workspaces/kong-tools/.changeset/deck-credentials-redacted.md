---
'@veecode-platform/plugin-scaffolder-backend-module-kong': patch
---

The deck actions replace Kong credentials with `[redacted]` in the task log, in the error, and in the `syncResult` and
`pingResult` outputs. deck still receives the same headers. Nothing to configure.
