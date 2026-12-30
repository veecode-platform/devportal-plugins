---
'@veecode-platform/backstage-plugin-platform-value': patch
'@veecode-platform/backstage-plugin-platform-value-backend': patch
'@veecode-platform/backstage-plugin-platform-value-common': patch
---

The column **Where the estimate comes from** follows the language of the page. A run that took its estimate after it had started shows "(filled in later, from the template's current estimate)" in English and the same note in Portuguese.

The backend stores the note in English. Runs stored with the note in Portuguese stay as they are in the database, and the page translates them too. Upgrade the frontend and the backend together: an earlier frontend shows the note as it is stored.
