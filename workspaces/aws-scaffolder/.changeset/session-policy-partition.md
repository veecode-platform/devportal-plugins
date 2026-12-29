---
'@veecode-platform/plugin-scaffolder-backend-module-aws-app-secrets': patch
---

The session policy of each action names the secrets and the user pool in the AWS partition of `appSecrets.writerRoleArn`, such as `aws-us-gov` or `aws-cn`. With a role in the `aws` partition, the policy is the same as before.
