---
'devportal-marketplace-backend': minor
---

`extensions.installation.enabled: false` now turns off plugin installation. The backend answers 403 and names the key when someone installs, enables, disables or configures a plugin or a package. The catalog and the stored configuration stay readable. A portal that does not set the key, or sets it to `true`, works as before.
