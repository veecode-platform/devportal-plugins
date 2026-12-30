---
'@veecode-platform/backstage-plugin-gitlab-pipelines': patch
---

An action button appears only when the person owns the entity and holds the permission of that action:

- Run Pipeline, and Run in the Jobs card: `gitlab.pipeline.trigger`.
- Play and retry of a job: `gitlab.pipeline.play`.
- Cancel of a pipeline or a job, and Stop in the Jobs card: `gitlab.pipeline.cancel`.

The backend checks the same permissions, as before. If an owner misses a button after the upgrade, grant the permission to their role. With `permission.enabled` false every owner sees all the buttons.
