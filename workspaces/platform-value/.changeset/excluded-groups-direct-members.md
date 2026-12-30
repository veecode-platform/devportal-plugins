---
'@veecode-platform/backstage-plugin-platform-value-backend': patch
---

The README and the configuration schema say that `platformValue.timeSaved.excludedGroups` covers the direct members of each group. List each sub-group that has people, and leave out a parent group that holds only sub-groups, because a group without direct members fails the collection.
