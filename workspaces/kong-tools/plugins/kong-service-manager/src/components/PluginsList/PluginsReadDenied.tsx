import Alert from '@mui/material/Alert';
import { kongPluginsReadPermission } from '@veecode-platform/backstage-plugin-kong-service-manager-common';
import { useTranslation } from '../../hooks/useTranslation';

export function PluginsReadDenied() {
  const { t } = useTranslation();
  return (
    <Alert severity="warning">
      {t('homepage.pluginsReadDenied', {
        permission: kongPluginsReadPermission.name,
      })}
    </Alert>
  );
}
