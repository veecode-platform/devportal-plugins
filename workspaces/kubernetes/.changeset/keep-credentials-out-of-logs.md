---
'@veecode-platform/plugin-kubernetes-backend-module-getsecret': patch
---

The logs and the error messages of the module carry names, addresses and status codes, and no credential. The debug log names the cluster, the server and the kubeconfig user. When a Secret cannot be read, the error gives the HTTP status and the message of the Kubernetes API, or the network error. For any other failure it gives the type of the error.
