# @veecode-platform/plugin-kubernetes-module-veecode-auth

Frontend module (new frontend system) for the Backstage Kubernetes plugin. It replaces the plugin's
`api:kubernetes/auth-providers` extension with one that knows one more provider, `veecodeauth`, resolved
on the server. Every stock provider (`serviceAccount`, `google`, `aks`, `oidc.*`...) keeps working.

It is the frontend counterpart of
[`@veecode-platform/plugin-kubernetes-backend-module-getsecret`](../kubernetes-backend-module-getsecret/README.md),
which registers the `veecodeauth` strategy (the same token sources as its `serviceAccount`: a Secret, an
environment variable or a file). Without this module, a cluster with `authProvider: veecodeauth` makes the
Kubernetes tab fail with `authProvider "veecodeauth" has no KubernetesAuthProvider defined for it`.

A cluster that keeps `authProvider: serviceAccount` does not need this module.

## Dynamic installation (DevPortal 4.x)

Enable the Kubernetes frontend and backend from the catalog index, the getsecret module and this module.
The default export is the module, so no wiring is needed:

```yaml
plugins:
  - package: oci://quay.io/veecode/veecode-platform-plugin-kubernetes-module-veecode-auth:<tag>!veecode-platform-plugin-kubernetes-module-veecode-auth
    disabled: false
```

A cluster then uses it with:

```yaml
kubernetes:
  clusterLocatorMethods:
    - type: config
      clusters:
        - name: my-cluster
          url: https://my-cluster.example.com
          authProvider: veecodeauth
          authMetadata:
            source: secret
            secretName: my-cluster-token
            namespace: devportal
```
