---
'@veecode-platform/backstage-plugin-gitlab-pipelines-backend': minor
'@veecode-platform/gitlab-pipelines-common': minor
'@veecode-platform/backstage-plugin-gitlab-pipelines': minor
---

Add the `gitlab.pipeline.read.all` permission. Its holder can read the pipelines, jobs, branches and teardown operations of any entity, without owning it. Write routes still require their own permission and ownership, and the grant is not evaluated when the permission framework is off. The UI offers pipeline and job actions only to the entity's owner.
