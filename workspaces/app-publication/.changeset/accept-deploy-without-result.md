---
'@veecode-platform/plugin-scaffolder-backend-module-app-publication': minor
---

Add the optional setting `appPublication.acceptDeployWithoutResult`, `false` by default. When it is `true`, a deploy job that succeeds and leaves no result file counts as published in `get-app-status` and `wait-for-app-publication`. The next step then says that the smoke check was not verified, and the `deploy` has the code `no_detail`. This holds for an app without a piece too: `get-app-status` then gives the state of its last deploy, not `no_pieces`. A result file that is there but is not valid does not count as published.

Without the setting, a published deploy still needs a valid result file. Declare the setting in the same change that installs this version: earlier versions refuse an `appPublication` block with a key they do not know, and then register neither status action.
