# @veecode-platform/plugin-kubernetes-module-veecode-auth

## 0.1.0

### Minor Changes

- First release. The `veecodeauth` frontend module (new frontend system), until now only in the workspace's
  development app (`packages/app/src/veecodeKubernetesAuthModule.ts`), becomes a publishable package that exports
  the module as default. It delegates every stock provider to `KubernetesAuthProviders` instead of writing to its
  private map.
