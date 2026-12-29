---
'@veecode-platform/backstage-plugin-github-workflows': patch
'@veecode-platform/github-workflows-common': patch
---

Links follow your portal and your GitHub:

- The commit link opens the repository on its own GitHub host, GitHub Enterprise included.
- The logs button of the table and the workflow name in the card open the run in the plugin's tab, at any path, and keep the base path of the portal. When no tab shows the plugin, the card uses `/ci-cd`, as before.
