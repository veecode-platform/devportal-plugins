---
'@veecode-platform/backstage-plugin-about': minor
'@veecode-platform/backstage-plugin-about-backend': patch
---

The Info tab looks for a newer version only when `about.latestVersionUrl` is set at the top level of `app-config.yaml`. The value is the address of a JSON document with a `version` field. The tab offers the update when that version is newer than the installed one.

There is no default address. Without the setting, the page makes no request to another site, shows the installed version, and names the setting. The startup log of the backend names it too. A version that the portal does not know shows as "Not reported by this installation".
