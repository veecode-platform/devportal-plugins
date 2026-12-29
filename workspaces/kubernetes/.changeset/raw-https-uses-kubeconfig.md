---
'@veecode-platform/plugin-kubernetes-backend-module-getsecret': minor
---

With `veecode.kubernetes.fetchSecretWithRawHttps: true`, the Secret request uses the whole kubeconfig, like `kubectl`: token, client certificate, certificate authority, server name and proxy. Inside a cluster it uses the ServiceAccount token and the certificate authority of the pod.

In a portal that starts the library `global-agent`, as the DevPortal images do, `proxy-url` of the kubeconfig has effect only with the environment variable `GLOBAL_AGENT_FORCE_GLOBAL_AGENT=false`.

The certificate of the Kubernetes API is verified. If it has another authority or another host name than the kubeconfig, set `certificate-authority-data` or `tls-server-name` in the `cluster` entry of the kubeconfig. For a local cluster, `insecure-skip-tls-verify: true` in the same entry accepts any certificate. Installations without `fetchSecretWithRawHttps` have nothing to set.
