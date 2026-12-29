import { createPermission } from '@backstage/plugin-permission-common';

/**
 * Lets the caller read the host name, operating system, memory and load of the
 * server that runs the portal.
 *
 * @public
 */
export const aboutHostReadPermission = createPermission({
  name: 'about.host.read',
  attributes: { action: 'read' },
});

/** @public */
export const aboutPermissions = [aboutHostReadPermission];
