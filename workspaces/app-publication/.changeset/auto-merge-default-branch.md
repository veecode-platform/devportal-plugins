---
'@veecode-platform/plugin-scaffolder-backend-module-app-publication': patch
---

When a template step gives no `targetBranch`, the `gitlab:merge-request:auto-merge` action expects the merge request to target the project's default branch, as GitLab reports it. The value used to be `main`. Nothing changes for a project whose default branch is `main` or for a step that gives `targetBranch`. A template that opens requests into `main` in a project with another default branch must add `targetBranch: main` to the input of that step.
