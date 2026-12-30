# @veecode-platform/backstage-plugin-about

## 1.3.0

### Minor Changes

- 316bbe9: The Info tab looks for a newer version only when `about.latestVersionUrl` is set at the top level of `app-config.yaml`. The value is the address of a JSON document with a `version` field. The tab offers the update when that version is newer than the installed one.

  There is no default address. Without the setting, the page makes no request to another site, shows the installed version, and names the setting. The startup log of the backend names it too. A version that the portal does not know shows as "Not reported by this installation".

- 1a2ab54: The new optional setting `about.support.items` in `app-config.yaml` replaces the contacts of the Support tab. Each item has a `title` and a `url`, and can have a `description` and an `icon`. An empty list removes the tab. Without the setting, the tab shows the contacts of VeeCode, as before.

## 1.2.1

### Patch Changes

- 1f3fb05: Declare `@backstage/errors` as a direct dependency; it was previously resolved through hoisting.

## 1.2.0

### Minor Changes

- 0cb6b86: Ship through the export overlay as OCI images instead of npm (plugins ADR-0010), built on the Backstage 1.52.0 host line. 1.1.0 was the last npm release; its source version had not been committed back, so this change starts from 1.1.0.
