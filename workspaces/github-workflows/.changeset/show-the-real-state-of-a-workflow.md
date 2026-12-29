---
'@veecode-platform/backstage-plugin-github-workflows-backend': patch
'@veecode-platform/backstage-plugin-github-workflows': patch
---

A workflow that never ran shows the run icon, and no longer an error. A run that ended as neutral, stale, skipped, or action required has its own label, and "Timed out" stays only for a run that timed out. A run that GitHub could not start (`startup_failure`) shows an error.

The `/workflows` endpoint now answers the conclusion `default`, and no longer `failure`, for a workflow that never ran.
