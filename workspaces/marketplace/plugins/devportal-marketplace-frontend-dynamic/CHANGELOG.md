# devportal-marketplace-frontend-dynamic

## 0.4.2

### Patch Changes

- Saving from the package page keeps the first list of the configuration. The page removed its first dash, so a configuration with a list, such as the Azure DevOps organizations, reached the backend as invalid YAML (#120).

- Updated dependencies
  - devportal-marketplace-frontend@0.4.2

## 0.4.1

### Patch Changes

- The missing-variable warning reads in Portuguese when the portal is in Portuguese, and the dynamic package exposes the Marketplace translations to the app as `./translations`. Before, no Marketplace translation reached a 4.x portal.

  Enabling a plugin from the menu of its page, or a package from the "Installed packages" list, shows the same warning as the installation when the backend refuses it.

  The alerts and the empty catalog page link to the VeeCode documentation instead of Red Hat's.

- Updated dependencies
  - devportal-marketplace-frontend@0.4.1

## 0.4.0

### Minor Changes

- Refuse a plugin or package configuration that reads environment variables the portal pod does not have. Saving it (`POST /plugin/:namespace/:name/configuration`, `POST /package/:namespace/:name/configuration`) and installing it from the card or the enable toggle (`PATCH .../configuration/disable` with `disabled: false`, which stores the package's first `appConfigExamples` entry) look for every `${NAME}` in the values of the enabled entries; when any variable is missing from the process the route answers 400 `InputError` with the names only, never values, and stores nothing. Before, such a configuration was stored and kept the portal from starting at the next restart. `${NAME:-fallback}` passes when the fallback is not empty and `$${NAME}` is a literal, as in `@backstage/config-loader`; values typed in the editor without `${...}` pass.

  The alert that blocks Install on the install page, the package edit page and the plugin card now names the missing variables, says that a variable added to the pod is only read after the restart, that passwords, tokens and client secrets go in pod variables and never in the editor (its content is stored in plain text), and links the plugin source code. English plus the de, es, fr, it and ja translations.

### Patch Changes

- Updated dependencies
- Updated dependencies
  - devportal-marketplace-frontend@0.4.0

## 0.3.2

### Patch Changes

- Align the dynamic wrapper with `devportal-marketplace-frontend` at 0.3.2, so the Marketplace artifact ships the YAML syntax check on plugin install under the same version as its base package.
- Updated dependencies [478d087]
  - devportal-marketplace-frontend@0.3.2

## 0.3.1

### Patch Changes

- Align the dynamic wrapper with `devportal-marketplace-frontend` at 0.3.1, so the Marketplace card artifact ships the pending-chip and confirm-click fixes under the same version as its base package.
- Updated dependencies [2b2c521]
  - devportal-marketplace-frontend@0.3.1

## 0.3.0

### Minor Changes

- 9ec789d: Align the dynamic wrapper with `devportal-marketplace-frontend` at 0.3.0, so the wrapper and its base package are published under one version.

### Patch Changes

- Updated dependencies [9ec789d]
  - devportal-marketplace-frontend@0.3.0

## 0.2.0

### Minor Changes

- bf8abf2: Align the dynamic wrapper with `devportal-marketplace-frontend` at 0.2.0, so the wrapper and its base package are published under one version.

### Patch Changes

- Updated dependencies [0df26c6]
  - devportal-marketplace-frontend@0.2.0
