---
'@veecode-platform/backstage-plugin-github-workflows': patch
---

A workflow started from the parameters dialog receives the values typed there. It received none, so GitHub used the defaults of the workflow. A checkbox whose default is `true` starts checked in that dialog. It started unchecked, and the run still used `true`.
