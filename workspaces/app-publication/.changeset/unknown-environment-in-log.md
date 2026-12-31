---
'@veecode-platform/plugin-scaffolder-backend-module-app-publication': patch
---

When a deploy job's result file names an environment that is not in `appPublication.environments` (`dev` by default), the backend logs a warning with that environment and the name of the setting. The deploy still does not count as published. To follow deploys of other environments, list every one of them in `appPublication.environments` of the app configuration: the list replaces the default.
