---
'@veecode-platform/backstage-plugin-gitlab-pipelines': patch
---

The Jobs card (`GitlabJobs`) shows the status of the pipeline that each entry started. It reads the status from GitLab every 10 seconds, until the pipeline ends or waits for a manual job.

- An entry that started no pipeline since the page was opened has a neutral icon.
- Stop cancels the pipeline that the entry started, also when the project has a newer one.
- An entry of `gitlab.com/jobs` without a variable, such as `Deploy` instead of `Deploy:DEPLOY`, has a disabled button that says what is missing.

Run creates a pipeline with the variable set to `true`, as before. While that pipeline is in progress the entry offers Stop, and Run comes back when the pipeline ends or waits for a manual job. There is nothing to configure.
