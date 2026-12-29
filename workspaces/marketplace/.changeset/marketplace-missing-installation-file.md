---
'devportal-marketplace-backend': minor
'devportal-marketplace-frontend': minor
'devportal-marketplace-frontend-dynamic': minor
---

A portal without `extensions.installation.saveToSingleFile.file` now says so. The change is still stored in the database. The backend logs a warning when it starts, each change shows on the screen that no installation file is written, and the answer of the four write routes has the key in `warnings.missingConfigurationKey`. A portal that sets the key sees no difference.
