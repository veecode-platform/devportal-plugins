---
'@aws/cost-insights-plugin-for-backstage-backend': minor
---

Two settings of the cost per app have a default that fits any cluster:

- `aws.costInsights.opencost.platformNamespaces` defaults to `kube-system`. The cost of a workload in any other namespace goes to the app that its label names, or to no app. The report is computed when it is asked for, so past months change too.
- `aws.costInsights.usage.volumeStorageClass` has no default. Without it, the files line is not measured for the days read from this version on, and the startup log and the cost page name the setting.

A portal that did not set these keys used the values below. To keep the same figures, set them before the upgrade. A day that the backend reads before `volumeStorageClass: efs-apps` is set stays without a files line.

```yaml
aws:
  costInsights:
    opencost:
      platformNamespaces:
        - kong
        - observability
        - kube-system
        - platform
        - platform-db
        - karpenter
        - reloader
        - keda
        - cnpg-system
        - external-secrets
        - opentelemetry-operator-system
    usage:
      volumeStorageClass: efs-apps
```
