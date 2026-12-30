# @veecode-platform/plugin-kubernetes-backend-module-getsecret

## 2.1.0

### Minor Changes

- The module runs on Backstage 1.54.9 with the changes of 2.0.1: a cluster with `authMetadata.secretName` is reached at its own `url`, also from a portal that runs inside another cluster. The embedded Kubernetes libraries are those of 1.54.9: backend 0.21.10, node 0.4.7 and common 0.9.12.

  What to check when you come from 1.x:

  - The certificate of each cluster is verified. Set `caData` or `caFile` in the cluster when a private authority signs it.
  - If the cluster where the portal runs has a `secretName`, its `url` and its certificate authority are now used.
  - The default providers of the Kubernetes backend stay registered next to `serviceAccount`. Set `veecode.kubernetes.addDefaultKubernetesAuthStrategies: false` to register `serviceAccount` only.

## 2.0.1

### Patch Changes

- In a portal that runs inside a cluster, a cluster with `authMetadata.secretName` is reached at its own `url`, with the token from its source. The entity tab and the Kubernetes proxy use the `caData`, `caFile` and `skipTLSVerify` of that cluster. A cluster without `secretName` keeps the address and the token of the cluster where the portal runs. If the cluster where the portal runs has a `secretName`, check two values before the upgrade, because the module now uses both: a `url` that the portal reaches, such as `https://kubernetes.default.svc`, and its certificate authority, in `caData` or with `caFile: /var/run/secrets/kubernetes.io/serviceaccount/ca.crt`.

## 2.0.0

The last version on npm is 1.1.0. This one has two breaking changes: a changed default and the check of the certificate of the Kubernetes API.

### Major Changes

- 790c187: The module keeps the auth providers of the Kubernetes backend by default: `aks`, `aws`, `azure`, `google`, `googleServiceAccount`, `localKubectlProxy` and `oidc`, next to its own `serviceAccount`. The default of `veecode.kubernetes.addDefaultKubernetesAuthStrategies` is now `true`. A configuration that has the key at `false` stays as it is: remove the key to use the other providers.

  Set the key to `false` to register only `serviceAccount`, as with the previous default. A portal needs it when another module registers its own version of one of these providers, because the last module to start is the one in use. The `aws` provider reads the `aws` block of the app configuration when the portal starts, so an invalid block stops the portal with an error that names it.

- 12df497: With `veecode.kubernetes.fetchSecretWithRawHttps: true`, the Secret request uses the whole kubeconfig, like `kubectl`: token, client certificate, certificate authority, server name and proxy. Inside a cluster it uses the ServiceAccount token and the certificate authority of the pod.

  In a portal that starts the library `global-agent`, as the DevPortal images do, `proxy-url` of the kubeconfig has effect only with the environment variable `GLOBAL_AGENT_FORCE_GLOBAL_AGENT=false`.

  The certificate of the Kubernetes API is verified. If it has another authority or another host name than the kubeconfig, set `certificate-authority-data` or `tls-server-name` in the `cluster` entry of the kubeconfig. For a local cluster, `insecure-skip-tls-verify: true` in the same entry accepts any certificate. Installations without `fetchSecretWithRawHttps` have nothing to set.

### Patch Changes

- c316e82: Bundle `@backstage/plugin-kubernetes-backend`, `-node` and `-common` into the dynamic export instead of expecting the portal to provide them. DevPortal 3.x ships the kubernetes backend as a dynamic plugin with those libraries in its own tree, so the module failed to load with `Cannot find module '@backstage/plugin-kubernetes-node'`. The workspace pins the three embedded kubernetes libraries to the Backstage 1.52.0 release versions the portal runs, the same ones its own kubernetes backend plugin carries.
- ebc77ff: The README names the minimum version of the Kubernetes backend, `@backstage/plugin-kubernetes-backend` 0.21.10. With that version, a cluster that uses a ServiceAccount token is defined in `app-config`, and the catalog entity only refers to it by name. The README has the corrected examples and the steps to move a cluster from the catalog to `app-config`.
- 805a405: The logs and the error messages of the module carry names, addresses and status codes, and no credential. The debug log names the cluster, the server and the kubeconfig user. When a Secret cannot be read, the error gives the HTTP status and the message of the Kubernetes API, or the network error. For any other failure it gives the type of the error.

## 1.2.0

### Patch Changes

- Bundle `@backstage/plugin-kubernetes-backend`, `-node` and `-common` into the dynamic export instead of expecting
  the portal to provide them (DevPortal ships the kubernetes backend as a dynamic plugin with those libraries in its
  own tree, so the module failed to load with `Cannot find module '@backstage/plugin-kubernetes-node'`).
- The embedded kubernetes libraries follow Backstage 1.54.9, the release DevPortal 4.x runs: backend 0.21.10,
  node 0.4.7, common 0.9.12 (they were still pinned to the 1.52.0 ones).
- Version 1.2.0, and not 1.0.4: npm already has a 1.1.0, built without the bundled libraries.
