import { createPermission } from '@backstage/plugin-permission-common';

/**
 * A basic permission: it has no resource type, so it is checked without an
 * app. Holding it lets the caller read the publication of any app, as an owner
 * may. It never opens a write, and with the permission framework off it is not
 * evaluated, so only the owner reads (see requireOwnedSystem).
 */
export const appPublicationReadAllPermission = createPermission({
  name: 'app-publication.read.all',
  attributes: { action: 'read' },
});

export const appPublicationPermissions = [appPublicationReadAllPermission];
