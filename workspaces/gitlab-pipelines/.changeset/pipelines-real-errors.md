---
'@veecode-platform/backstage-plugin-gitlab-pipelines': patch
---

The pipelines table and the Jobs card show the error that they had:

- An error in another part of the page leaves the pipelines table as it is.
- When GitLab or the backend refuses the pipelines or the branches, the card shows the reason, and does not keep loading or say that there is no data.
- A project without pipelines shows "No pipelines found".

The table and the card start again when the page moves from one entity to another, so they show only the errors, the pipelines and the entries of the entity on the screen. In earlier versions the entries of the previous entity stayed in the Jobs card.
