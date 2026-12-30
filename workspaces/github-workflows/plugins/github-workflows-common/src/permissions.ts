import { createPermission } from '@backstage/plugin-permission-common';

export const githubWorkflowReadPermission = createPermission({
  name: 'github.workflow.read',
  attributes: { action: 'read' },
});

export const githubWorkflowRunPermission = createPermission({
  name: 'github.workflow.run',
  attributes: { action: 'create' },
});

export const githubWorkflowCancelPermission = createPermission({
  name: 'github.workflow.cancel',
  attributes: { action: 'delete' },
});

export const githubWorkflowLogsReadPermission = createPermission({
  name: 'github.workflow.logs.read',
  attributes: { action: 'read' },
});

export const githubWorkflowsPermissions = [
  githubWorkflowReadPermission,
  githubWorkflowRunPermission,
  githubWorkflowCancelPermission,
  githubWorkflowLogsReadPermission,
];
