---
'@veecode-platform/plugin-scaffolder-backend-module-app-publication': patch
---

The backend logs a warning with the Components that `get-app-status` and `wait-for-app-publication` leave out because of their names. A Component counts as a piece of an app only if its name, without the `<app>-` prefix, matches `^[a-z][a-z0-9-]{0,30}$`. When an app has Components and none of their names fits, the next step says that, and not that the app has no piece. The state stays `no_pieces` in `get-app-status` and `merged` in `wait-for-app-publication`.
