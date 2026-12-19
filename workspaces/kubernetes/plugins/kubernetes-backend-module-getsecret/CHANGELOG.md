# @veecode-platform/plugin-kubernetes-backend-module-getsecret

## 1.2.0

### Minor Changes

- Register the same strategy also as `veecodeauth`, besides `serviceAccount`. A cluster with
  `authProvider: veecodeauth` needs the frontend module `@veecode-platform/plugin-kubernetes-module-veecode-auth`,
  which resolves that provider on the server. Clusters with `authProvider: serviceAccount` are unchanged.

### Patch Changes

- Bundle `@backstage/plugin-kubernetes-backend`, `-node` and `-common` into the dynamic export instead of expecting
  the portal to provide them (DevPortal ships the kubernetes backend as a dynamic plugin with those libraries in its
  own tree, so the module failed to load with `Cannot find module '@backstage/plugin-kubernetes-node'`).
- The embedded kubernetes libraries follow Backstage 1.54.9, the release DevPortal 4.x runs: backend 0.21.10,
  node 0.4.7, common 0.9.12 (they were still pinned to the 1.52.0 ones).
- Version 1.2.0, and not 1.0.4: npm already has a 1.1.0, built without the bundled libraries.
