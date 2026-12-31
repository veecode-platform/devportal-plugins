---
'@veecode-platform/backstage-plugin-platform-value': minor
---

The exports of the old frontend system move from the package root to `./legacy`. The root keeps the plugin of the new frontend system as the default export, and what both systems use.

**Breaking.** An app on the old frontend system changes the import path:

```diff
- import { PlatformValuePage } from '@veecode-platform/backstage-plugin-platform-value';
+ import { PlatformValuePage } from '@veecode-platform/backstage-plugin-platform-value/legacy';
```

In a dynamic plugin configuration of the old system, add `module: Legacy` next to the `importName` of each export listed below.

Moved: `PlatformValuePage`, `platformValuePlugin`. A portal on the new frontend system needs no change.
