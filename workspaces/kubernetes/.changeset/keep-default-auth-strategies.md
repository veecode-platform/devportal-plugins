---
'@veecode-platform/plugin-kubernetes-backend-module-getsecret': minor
---

The module keeps the auth providers of the Kubernetes backend by default: `aks`, `aws`, `azure`, `google`, `googleServiceAccount`, `localKubectlProxy` and `oidc`, next to its own `serviceAccount`. The default of `veecode.kubernetes.addDefaultKubernetesAuthStrategies` is now `true`. A configuration that has the key at `false` stays as it is: remove the key to use the other providers.

Set the key to `false` to register only `serviceAccount`, as with the previous default. A portal needs it when another module registers its own version of one of these providers, because the last module to start is the one in use. The `aws` provider reads the `aws` block of the app configuration when the portal starts, so an invalid block stops the portal with an error that names it.
