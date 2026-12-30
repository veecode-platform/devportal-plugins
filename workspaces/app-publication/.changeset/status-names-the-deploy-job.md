---
'@veecode-platform/plugin-scaffolder-backend-module-app-publication': patch
---

When an app has a piece and no deploy yet, the next step of `get-app-status` also names the deploy job that the pipeline needs. If a pipeline of the default branch ended without that job, it says to check `appPublication.deployJobName` instead of pushing again. The `state` (`not_published`) is the same as before.
