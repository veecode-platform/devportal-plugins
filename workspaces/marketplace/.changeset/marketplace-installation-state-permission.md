---
'devportal-marketplace-backend': minor
'devportal-marketplace-frontend': patch
'devportal-marketplace-frontend-dynamic': patch
'devportal-pending-changes': patch
'devportal-pending-changes-dynamic': patch
---

`GET /api/extensions/loaded-plugins` and `GET /api/extensions/pending-changes` check the permission `extensions.plugin.configuration.read`, which the Marketplace already uses for the stored configuration. A conditional decision returns only the packages of the plugins that match it.

In a portal with the permission framework turned on, a user without this permission no longer sees the loaded plugins, the pending and failed states on the plugin cards, or the pending-changes button in the header. The catalog stays open. To bring them back, give `extensions.plugin.configuration.read` (action `read`) to the role. A portal without the permission framework works as before.

After a refusal, the button does not ask the backend again until the page is loaded again.

The "Installed packages" tab shows no count when it cannot read the list, and the table shows the reason.
