import { createPermission } from '@backstage/plugin-permission-common';

/** Lets its holder read the logs of every app, not only of their own. */
export const appLogsReadAllPermission = createPermission({
  name: 'app-logs.read.all',
  attributes: { action: 'read' },
});

export const appLogsPermissions = [appLogsReadAllPermission];
