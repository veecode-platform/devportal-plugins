---
'@veecode-platform/backstage-plugin-gitlab-pipelines-backend': minor
---

The backend finds the GitLab host of an entity in this order:

1. The host of the entity's address in the catalog (`backstage.io/source-location`, or else `backstage.io/managed-by-location`), when it is `gitlab.com` or a host of `integrations.gitlab`.
2. The only GitLab of `integrations.gitlab` that has a token. An entity that the catalog reads from a file or from another service works without an extra annotation.

When neither gives a host, because `integrations.gitlab` has a token for several, the plugin answers with an error that names the entity and the annotation to set. If your portal has a token for more than one GitLab, add this annotation to the entities that the catalog reads from a file or from another service, those on `gitlab.com` included:

```yaml
metadata:
  annotations:
    backstage.io/source-location: url:https://gitlab.example.com/example-org/example-app
```
