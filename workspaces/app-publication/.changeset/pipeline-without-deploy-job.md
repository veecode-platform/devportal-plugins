---
'@veecode-platform/plugin-scaffolder-backend-module-app-publication': patch
---

When a change is on the default branch, the app has a piece and the pipeline has no job named in `appPublication.deployJobName` (`deploy` by default), the next step of `wait-for-app-publication` says that it found no job with that name and read no deploy of the change. An app without a piece gets the same next step when `appPublication.acceptDeployWithoutResult` is `true`. Without that setting, the next step says that the app has no piece only when the catalog lists no Component for the app. The `state` (`merged`) and the other fields of the answer are the same as before. If the deploy job of your pipelines has another name, set it in `appPublication.deployJobName` of the app configuration.
