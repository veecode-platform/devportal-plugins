import Alert from '@mui/material/Alert';
import {
  kongPluginsReadPermission,
  kongRoutesReadPermission,
  kongServiceReadPermission,
} from '@veecode-platform/backstage-plugin-kong-service-manager-common';
import { useTranslation } from '../../hooks/useTranslation';

const DENIED = {
  service: {
    message: 'homepage.serviceReadDenied',
    permission: kongServiceReadPermission.name,
  },
  plugins: {
    message: 'homepage.pluginsReadDenied',
    permission: kongPluginsReadPermission.name,
  },
  routes: {
    message: 'homepage.routesReadDenied',
    permission: kongRoutesReadPermission.name,
  },
} as const;

export function ReadDenied({ content }: { content: keyof typeof DENIED }) {
  const { t } = useTranslation();
  const { message, permission } = DENIED[content];
  return <Alert severity="warning">{t(message, { permission })}</Alert>;
}
