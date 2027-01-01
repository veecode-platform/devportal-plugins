import { usePermission } from '@backstage/plugin-permission-react';
import {
  kongServiceReadPermission,
  kongRoutesReadPermission,
  kongPluginsReadPermission,
  kongApplyPluginServicePermission,
  kongUpdateServicePluginPermission,
  kongDisableServicePluginPermission,
  kongRouteCreatePermission,
  kongRouteUpdatePermission,
  kongRouteDeletePermission,
  kongApplyPluginRoutePermission,
  kongUpdateRoutePluginPermission,
  kongDisableRoutePluginPermission,
  kongPluginPromotePermission,
} from '@veecode-platform/backstage-plugin-kong-service-manager-common';

export function useKongPermissions() {
  const readService = usePermission({ permission: kongServiceReadPermission });
  const readRoutes = usePermission({ permission: kongRoutesReadPermission });
  const readPlugins = usePermission({ permission: kongPluginsReadPermission });
  const addServicePlugin = usePermission({ permission: kongApplyPluginServicePermission });
  const updateServicePlugin = usePermission({ permission: kongUpdateServicePluginPermission });
  const disableServicePlugin = usePermission({ permission: kongDisableServicePluginPermission });
  const createRoute = usePermission({ permission: kongRouteCreatePermission });
  const updateRoute = usePermission({ permission: kongRouteUpdatePermission });
  const deleteRoute = usePermission({ permission: kongRouteDeletePermission });
  const addRoutePlugin = usePermission({ permission: kongApplyPluginRoutePermission });
  const updateRoutePlugin = usePermission({ permission: kongUpdateRoutePluginPermission });
  const disableRoutePlugin = usePermission({ permission: kongDisableRoutePluginPermission });
  const promotePlugin = usePermission({ permission: kongPluginPromotePermission });

  const loading =
    readService.loading ||
    readRoutes.loading ||
    readPlugins.loading ||
    addServicePlugin.loading ||
    updateServicePlugin.loading ||
    disableServicePlugin.loading ||
    createRoute.loading ||
    updateRoute.loading ||
    deleteRoute.loading ||
    addRoutePlugin.loading ||
    updateRoutePlugin.loading ||
    disableRoutePlugin.loading ||
    promotePlugin.loading;

  return {
    loading,
    canReadService: readService.allowed,
    canReadRoutes: readRoutes.allowed,
    canReadPlugins: readPlugins.allowed,
    canAddServicePlugin: addServicePlugin.allowed,
    canUpdateServicePlugin: updateServicePlugin.allowed,
    canDisableServicePlugin: disableServicePlugin.allowed,
    canCreateRoute: createRoute.allowed,
    canUpdateRoute: updateRoute.allowed,
    canDeleteRoute: deleteRoute.allowed,
    canAddRoutePlugin: addRoutePlugin.allowed,
    canUpdateRoutePlugin: updateRoutePlugin.allowed,
    canDisableRoutePlugin: disableRoutePlugin.allowed,
    canPromotePlugin: promotePlugin.allowed,
  };
}
