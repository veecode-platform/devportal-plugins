---
'@veecode-platform/backstage-plugin-gitlab-pipelines-backend': minor
---

The permission `gitlab.pipeline.read.all` has effect only when the setting `gitlabPipelines.readAll` is true. It is false by default, because a policy that allows everything also grants the permission.

If your portal grants `gitlab.pipeline.read.all`, add the setting to the app configuration. Without it, the people who hold the permission read only the entities that they own:

```yaml
gitlabPipelines:
  readAll: true
```

It also needs `permission.enabled: true`. When one of the two is missing, the backend log names it at startup. The owner of an entity needs neither.
