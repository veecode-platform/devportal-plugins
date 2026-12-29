---
'@veecode-platform/plugin-kubernetes-backend-module-getsecret': patch
---

The README names the minimum version of the Kubernetes backend, `@backstage/plugin-kubernetes-backend` 0.21.10. With that version, a cluster that uses a ServiceAccount token is defined in `app-config`, and the catalog entity only refers to it by name. The README has the corrected examples and the steps to move a cluster from the catalog to `app-config`.
