import { createPermission } from '@backstage/plugin-permission-common';

/**
 * A basic permission: it has no resource type, so it is checked without an
 * app. Holding it lets the caller list the secret names and their states of any
 * app, as its owner may. It never opens a value, and with the permission
 * framework off it is not evaluated. Only list-app-secrets reads it
 * (see requireListableSystem).
 */
export const appSecretsListAllPermission = createPermission({
  name: 'aws-app-secrets.list.all',
  attributes: { action: 'read' },
});

export const appSecretsPermissions = [appSecretsListAllPermission];
