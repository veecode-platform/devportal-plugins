---
'@veecode-platform/plugin-scaffolder-backend-module-app-publication': patch
---

When the deploy job succeeds and leaves no result file the portal can read, the next step says that the job succeeded and that publication cannot be confirmed. The `state` (`failed`) and the `deploy` fields of the answer are the same as before. The README describes the result file a deploy job writes.
